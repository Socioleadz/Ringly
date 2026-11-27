'use strict';

/**
 * Incoming calls. Your SignalWire number asks POST /sw/inbound what to do; we answer with a
 * SWML script: ring the app for RING_SECONDS, and if nobody picks up (app closed, or declined),
 * tell us it was missed, play the greeting, record a voicemail and send it to /sw/voicemail.
 *
 *   POST /sw/inbound?k=…    SignalWire → SWML script   (logs the call, makes a contact if new)
 *   POST /sw/missed?k=…     from the script: nobody answered → notification + "call them back"
 *   POST /sw/voicemail?k=…  SignalWire recording callback → audio saved on the contact + notification
 *
 * These routes are public (SignalWire can't log in), so each URL carries a key derived from
 * APP_SECRET; requests without it are refused.
 */

const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const L = require('./logic');
const sw = require('./signalwire');
const push = require('./push');
const { normalizePhone } = require('./csv');

const router = express.Router();
router.use(express.json({ limit: '1mb' }));
router.use(express.urlencoded({ extended: false }));

function key() {
  const secret = process.env.APP_SECRET || process.env.APP_PASSWORD || 'local';
  return crypto.createHmac('sha256', secret).update('signalwire-webhook').digest('hex').slice(0, 32);
}
function base(req) {
  return (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}
const hook = (req, path, extra = '') => `${base(req)}/sw/${path}?k=${key()}${extra}`;

router.use((req, res, next) => {
  if (req.query.k !== key()) return res.status(403).json({ error: 'bad key' });
  next();
});

/** "+1 (512) 555-0104" / "sip:+15125550104@…" / "tel:+1…" → "+15125550104" */
function callerNumber(v) {
  const s = String(v || '').replace(/^(sip:|tel:)/i, '').split('@')[0];
  return normalizePhone(s);
}

async function settingsFor() {
  const rows = await db.q("SELECT key, value FROM settings WHERE key IN ('greeting', 'ring_seconds')");
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    greeting: s.greeting || "Hi, you've reached me. Sorry I missed you. Please leave your name, your company and a good time to call back, and I'll get right back to you.",
    ring: Math.min(45, Math.max(8, parseInt(s.ring_seconds, 10) || 20)),
  };
}

/** a caller we've never seen becomes a contact, so they land on the Today list */
async function contactFor(phone, note = 'Called you first') {
  const k = L.phoneKey(phone);
  let c = k.length >= 7 ? await db.one('SELECT * FROM contacts WHERE phone_key = $1', [k]) : null;
  if (!c && k.length >= 10) {
    c = await db.one(
      `INSERT INTO contacts (company, phone, phone_key, source, stage, notes)
       VALUES ($1, $2, $3, 'inbound', 'New', $4) RETURNING *`,
      [`Caller ${phone}`, phone, k, note]
    );
  }
  return c;
}

router.post('/inbound', async (req, res, next) => {
  try {
    const call = (req.body && req.body.call) || {};
    const phone = callerNumber(call.from || req.body.From || req.body.from) || 'unknown';
    const c = phone !== 'unknown' ? await contactFor(phone) : null;
    const row = await db.one(
      `INSERT INTO calls (contact_id, phone, from_number, direction, outcome, reached, result, notes)
       VALUES ($1, $2, $3, 'inbound', 'No Answer', 'none', 'none', '') RETURNING id`,
      [c ? c.id : null, phone, callerNumber(call.to || req.body.To)]
    );
    const s = await settingsFor();
    let ringTo = null;
    try { ringTo = await sw.subscriberAddress(); } catch (e) { console.error('[inbound]', e.message); }
    const voicemail = [
      { request: { url: hook(req, 'missed', `&call=${row.id}`), method: 'POST', timeout: 5, headers: { 'Content-Type': 'application/json' }, body: '{}' } },
      { play: { url: `say:${s.greeting}` } },
      { record: { beep: true, format: 'mp3', max_length: 120, end_silence_timeout: 4, terminators: '#', status_url: hook(req, 'voicemail', `&call=${row.id}`) } },
      { hangup: {} },
    ];
    const main = ringTo
      ? [{ connect: { to: ringTo, timeout: s.ring, result: { case: { failed: voicemail } } } }, { hangup: {} }]
      : voicemail;
    res.type('application/json').send(JSON.stringify({ version: '1.0.0', sections: { main } }));
  } catch (e) { next(e); }
});

async function callWithContact(id) {
  const call = await db.one('SELECT * FROM calls WHERE id = $1', [Number(id) || 0]);
  const c = call && call.contact_id ? await db.one('SELECT * FROM contacts WHERE id = $1', [call.contact_id]) : null;
  return { call, c };
}
const label = (c, phone) => (c ? c.name || c.company : '') || phone;

/**
 * Top of Today: "they called you" / "they texted you". 2026-11-16: a prospect who had gone quiet
 * ("No response") or said no ("Not interested") and now gets in touch is back in play → Trying, tries 0.
 * Clients and do-not-call numbers keep their stage but still show on Today (logic.theyReached).
 */
async function flagTheyReached(c, note) {
  const re = L.reopenOnInbound(c);
  await db.q(
    `UPDATE contacts SET next_at = now(), next_kind = 'callback', next_note = $2, stage = $3, tries = $4, updated_at = now()
      WHERE id = $1`, [c.id, note, re.stage || c.stage, re.stage ? re.tries : c.tries]);
}

/** nobody answered: put them at the top of Today ("they called you") and tell every device */
router.post('/missed', async (req, res, next) => {
  try {
    const { call, c } = await callWithContact(req.query.call);
    if (!call) return res.json({ ok: false });
    await db.q("UPDATE calls SET notes = 'Missed call' WHERE id = $1 AND notes = ''", [call.id]);
    if (c) await flagTheyReached(c, 'They called you');
    await push.sendOnce(`missed:${call.id}`, {
      title: `Missed call: ${label(c, call.phone)}`, body: 'They may leave a voicemail — call them back soon',
      url: c ? `/#contact=${c.id}` : '/', tag: `call-${call.id}`,
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/** recording finished: save the audio on the call, mark it a voicemail, notify */
router.post('/voicemail', async (req, res, next) => {
  try {
    const p = (req.body && req.body.params) || req.body || {};
    const url = p.url || p.record_url || p.RecordingUrl;
    const state = p.state || (url ? 'finished' : '');
    if (state !== 'finished' || !url) return res.json({ ok: true, ignored: state || 'no url' });
    const { call, c } = await callWithContact(req.query.call);
    if (!call) return res.json({ ok: false });
    if (await db.one('SELECT id FROM recordings WHERE call_id = $1', [call.id])) return res.json({ ok: true, dup: true });
    const { mime, buf } = await sw.download(url);
    const secs = Math.round(Number(p.duration) || 0);
    if (buf.length < 2000 && secs < 2) return res.json({ ok: true, ignored: 'empty' }); // hung up at the beep
    await db.q(
      `INSERT INTO recordings (call_id, contact_id, phone, duration, mime, bytes, consent, audio)
       VALUES ($1, $2, $3, $4, $5, $6, 'voicemail', $7)`,
      [call.id, c ? c.id : null, call.phone, secs, mime === 'audio/mp3' ? 'audio/mpeg' : mime, buf.length, buf]
    );
    await db.q("UPDATE calls SET outcome = 'Voicemail', notes = 'Left you a voicemail', duration = $2 WHERE id = $1", [call.id, secs]);
    await push.sendOnce(`vm:${call.id}`, {
      title: `New voicemail: ${label(c, call.phone)}`, body: secs ? `${secs} seconds — tap to listen` : 'Tap to listen',
      url: c ? `/#contact=${c.id}` : '/', tag: `call-${call.id}`,
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/**
 * 2026-11-03: incoming text. SignalWire posts the message (LaML webhook: From, To, Body); we log it
 * on the contact as an inbound "Text" row (body in notes), put them on Today and notify every device.
 */
router.post('/sms', async (req, res, next) => {
  try {
    const b = req.body || {};
    const phone = callerNumber(b.From || b.from) || 'unknown';
    const body = String(b.Body || b.body || '').trim();
    const c = phone !== 'unknown' ? await contactFor(phone, 'Texted you first') : null;
    await db.q(
      `INSERT INTO calls (contact_id, phone, from_number, direction, outcome, reached, result, notes)
       VALUES ($1, $2, $3, 'inbound', 'Text', 'none', 'none', $4)`,
      [c ? c.id : null, phone, callerNumber(b.To || b.to), body]
    );
    if (c) await flagTheyReached(c, 'They texted you');
    await push.sendOnce(`sms:${b.MessageSid || phone + body}`, {
      title: `Text from ${label(c, phone)}`, body: body.slice(0, 140) || '(no text)',
      url: c ? `/#contact=${c.id}` : '/', tag: `sms-${phone}`,
    });
    res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  } catch (e) { next(e); }
});

module.exports = { router, key, hook, base, callerNumber };
