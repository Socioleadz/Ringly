'use strict';

/**
 * Softphone CRM — one app for calling AND tracking: contacts, follow-ups, call history,
 * recordings and the scoreboard. SignalWire WebRTC for the calls, Postgres for the data.
 *
 *   GET  /healthz                       uptime check (no login)
 *   GET  /api/me  POST /api/login|logout
 *   GET  /api/config                    caller IDs, settings, SDK url
 *   GET  /api/token                     phone sign-in token for the browser (SignalWire / Twilio / Telnyx)
 *   GET  /api/today                     today's call list (due follow-ups, then new prospects)
 *   ?trade=roofing|solar on today / contacts / calls / stats → that trade only
 *   /api/contacts[/:id]                 list / detail (with history) / create / edit / delete
 *   POST /api/import                    CSV text or JSON rows from your scripts → contacts (skips known phones)
 *   POST /api/calls  PATCH /api/calls/:id   log a call, then what happened on it
 *   GET  /api/calls                     recent calls
 *   GET  /api/stats                     scoreboard
 *   /api/recordings                     upload / play
 *   GET|PUT /api/settings  GET /api/numbers
 *   /api/push/*                         notifications: key, subscribe, test
 *   POST /api/phone/inbound-setup       point your SignalWire numbers at /sw/inbound
 *   /sw/*                               SignalWire webhooks: incoming calls, missed, voicemail, tick
 */

require('dotenv').config({ path: process.env.ENV_PATH || require('path').join(__dirname, '.env') });

const path = require('path');
const express = require('express');
const db = require('./src/db');
const auth = require('./src/auth');
const phone = require('./src/phone');
const L = require('./src/logic');
const { toContact, rowsFromCsv, tradeOf, TRADES } = require('./src/importer');

/** ?trade=roofing|solar → that trade only; missing/unknown → null (everything) */
const tradeQ = (req) => (TRADES.includes(req.query.trade) ? req.query.trade : null);
const push = require('./src/push');
const inbound = require('./src/inbound');

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

// ── settings ────────────────────────────────────────────────────────────────
const DEFAULTS = {
  caller_ids: '', // filled from <PROVIDER>_CALLER_ID until you save your own list in Settings
  daily_target: '30',
  owner_goal: '30',
  record_mode: 'one-party', // off | one-party | ask
  preview_secs: '5',        // pre-call card: dial after N seconds, 0 = wait for a tap
  script: '',
  greeting: '',
  ring_seconds: '20',
};
async function settings() {
  const rows = await db.q('SELECT key, value FROM settings');
  const s = { ...DEFAULTS, caller_ids: phone.callerIdEnv(), ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  return {
    callerIds: s.caller_ids.split(/[\s,;]+/).map((n) => n.replace(/[^\d+]/g, '')).filter((n) => n.length >= 8),
    dailyTarget: Math.max(1, parseInt(s.daily_target, 10) || 30),
    ownerGoal: Math.max(1, parseInt(s.owner_goal, 10) || 30),
    recordMode: ['off', 'one-party', 'ask'].includes(s.record_mode) ? s.record_mode : 'one-party',
    previewSecs: Math.min(30, Math.max(0, parseInt(s.preview_secs, 10) || 0)),
    script: s.script,
    greeting: s.greeting,
    ringSeconds: Math.min(45, Math.max(8, parseInt(s.ring_seconds, 10) || 20)),
  };
}

// ── open routes ─────────────────────────────────────────────────────────────
app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.get('/api/me', (req, res) => res.json({ authed: auth.allowed(req), needsPassword: auth.needsPassword() }));
app.post('/api/login', auth.login);
app.post('/api/logout', auth.logout);

// SignalWire webhooks (key in the URL instead of a login)
app.use('/sw', inbound.router);
app.all('/sw/tick', wrap(async (_req, res) => res.json({ ok: true, reminders: await push.tick() })));
// Twilio: the TwiML App's Voice URL points here (shown in Settings); dials the number the browser asked for
app.post('/sw/twilio-voice', wrap(async (req, res) => {
  const b = req.body || {};
  res.type('text/xml').send(phone.twilio.voiceTwiml(b.To, b.CallerId, (await settings()).callerIds));
}));

app.use('/api', auth.guard);

// ── phone ───────────────────────────────────────────────────────────────────
app.get('/api/config', wrap(async (req, res) => {
  res.json({
    ...(await settings()), provider: phone.name(), providerLabel: phone.label(), sdkUrl: phone.sdkUrl(), phoneOpts: phone.browserOptions(),
    phoneReady: phone.configured(), inbound: phone.inbound(),
    twilioVoiceUrl: phone.name() === 'twilio' ? inbound.hook(req, 'twilio-voice') : '',
    tickUrl: inbound.hook(req, 'tick'),
    userTz: L.USER_TZ, stages: L.STAGES,
  });
}));

app.get('/api/token', wrap(async (_req, res) => {
  try {
    res.json(await phone.token());
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message });
  }
}));

app.get('/api/numbers', wrap(async (_req, res) => {
  try { res.json(await phone.listNumbers()); } catch (e) { bad(res, e.message, 502); }
}));

// ── contacts ────────────────────────────────────────────────────────────────
const EDITABLE = ['company', 'name', 'title', 'phone', 'other_phones', 'email', 'website', 'linkedin', 'city', 'state', 'timezone',
  'tier', 'signals', 'stage', 'next_at', 'next_kind', 'next_note', 'notes', 'leak_at', 'leak_done', 'review_at', 'review_held', 'tries', 'trade',
  'brief', 'tags', 'claude_notes', 'claude_notes_at'];
const DATES = new Set(['next_at', 'leak_at', 'review_at', 'claude_notes_at']);
/** "press 1, Ask for Kyle,press 1" → "Press 1, Ask for Kyle" (trimmed, no repeats, first letter capital) */
function cleanTags(v) {
  const seen = new Set();
  return String(v || '').split(',').map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean)
    .map((t) => t[0].toUpperCase() + t.slice(1))
    .filter((t) => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).join(', ');
}
const BOOLS = new Set(['leak_done', 'review_held']);

function cleanContact(body) {
  const out = {};
  for (const k of EDITABLE) {
    if (!(k in body)) continue;
    let v = body[k];
    if (DATES.has(k)) v = v && !isNaN(new Date(v)) ? new Date(v).toISOString() : null;
    else if (BOOLS.has(k)) v = Boolean(v);
    else if (k === 'tries') v = Math.max(0, parseInt(v, 10) || 0);
    else v = String(v ?? '').trim();
    if (k === 'stage' && !L.STAGES.includes(v)) continue;
    if (k === 'trade') v = tradeOf(v);
    if (k === 'tags') v = cleanTags(v);
    if (k === 'phone') v = require('./src/csv').normalizePhone(v);
    if (k === 'state') v = v.toUpperCase().slice(0, 2);
    out[k] = v;
  }
  if ('phone' in out) out.phone_key = L.phoneKey(out.phone);
  if (('state' in out || 'timezone' in out)) out.timezone = L.zoneName(out.timezone ?? body.timezone, out.state ?? body.state);
  return out;
}

async function updateContact(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return db.one('SELECT * FROM contacts WHERE id = $1', [id]);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  return db.one(`UPDATE contacts SET ${sets}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => fields[k])]);
}

async function insertContact(c) {
  const keys = Object.keys(c);
  const row = await db.one(
    `INSERT INTO contacts (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    keys.map((k) => c[k])
  );
  return row;
}

app.get('/api/contacts', wrap(async (req, res) => {
  const t = tradeQ(req);
  res.json(t
    ? await db.q('SELECT * FROM contacts WHERE trade = $1 ORDER BY updated_at DESC, id DESC', [t])
    : await db.q('SELECT * FROM contacts ORDER BY updated_at DESC, id DESC'));
}));

app.get('/api/contacts/:id', wrap(async (req, res) => {
  const c = await db.one('SELECT * FROM contacts WHERE id = $1', [Number(req.params.id) || 0]);
  if (!c) return bad(res, 'Contact not found', 404);
  const calls = await db.q('SELECT id, phone, from_number, direction, outcome, reached, result, duration, notes, started_at FROM calls WHERE contact_id = $1 ORDER BY started_at DESC', [c.id]);
  const recordings = await db.q('SELECT id, call_id, started_at, duration, bytes, consent FROM recordings WHERE contact_id = $1 ORDER BY started_at DESC', [c.id]);
  res.json({ ...c, calls, recordings });
}));

// 2026-11-25: call notes that ask Claude something ("Claude, what next?") and haven't had a Claude Notes reply since
app.get('/api/claude-asks', wrap(async (req, res) => {
  res.json(await db.q(`SELECT k.id AS call_id, k.started_at, k.notes, k.reached, k.result, c.id AS contact_id, c.name, c.company, c.trade,
      c.claude_notes, c.claude_notes_at
    FROM calls k JOIN contacts c ON c.id = k.contact_id
    WHERE k.notes ~* '\\mclaude\\M' AND (c.claude_notes_at IS NULL OR c.claude_notes_at < k.started_at)
    ORDER BY k.started_at`));
}));

app.post('/api/contacts', wrap(async (req, res) => {
  const c = cleanContact(req.body || {});
  if (!c.phone || c.phone_key.length < 7) return bad(res, 'A phone number is needed.');
  if (!c.name && !c.company) return bad(res, 'Add a name or a company.');
  const dupe = await db.one('SELECT id, name, company FROM contacts WHERE phone_key = $1', [c.phone_key]);
  if (dupe) return res.status(409).json({ error: `Already saved: ${dupe.name || dupe.company}`, id: dupe.id });
  await db.q('DELETE FROM removed WHERE phone_key = $1', [c.phone_key]); // adding by hand = you want them back
  res.status(201).json(await insertContact({ ...c, source: 'manual' }));
}));

app.put('/api/contacts/:id', wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await db.one('SELECT id FROM contacts WHERE id = $1', [id]))) return bad(res, 'Contact not found', 404);
  const c = cleanContact(req.body || {});
  if ('phone' in c && c.phone_key.length < 7) return bad(res, 'That phone number looks wrong.');
  res.json(await updateContact(id, c));
}));

app.delete('/api/contacts/:id', wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const gone = await db.one('SELECT phone_key FROM contacts WHERE id = $1', [id]);
  if (gone && gone.phone_key) {
    await db.q('INSERT INTO removed (phone_key) VALUES ($1) ON CONFLICT (phone_key) DO NOTHING', [gone.phone_key]);
  }
  await db.q('DELETE FROM recordings WHERE contact_id = $1', [id]);
  await db.q('DELETE FROM contacts WHERE id = $1', [id]);
  res.status(204).end();
}));

app.post('/api/import', wrap(async (req, res) => {
  const b = req.body || {};
  const source = String(b.source || 'import').slice(0, 30);
  const trade = tradeOf(b.trade);
  const rows = Array.isArray(b.rows) ? b.rows : typeof b.csv === 'string' ? rowsFromCsv(b.csv) : null;
  if (!rows) return bad(res, 'Send {csv: "..."} or {rows: [...]}.');
  const known = new Set((await db.q('SELECT phone_key FROM contacts')).map((r) => r.phone_key));
  const removed = new Set((await db.q('SELECT phone_key FROM removed')).map((r) => r.phone_key));
  const out = { added: 0, skipped: 0, noPhone: 0, deletedBefore: 0 };
  for (const raw of rows) {
    const c = toContact(raw, source, trade);
    if (!c) { out.noPhone++; continue; }
    const k = L.phoneKey(c.phone);
    if (known.has(k)) { out.skipped++; continue; }
    if (removed.has(k)) { out.deletedBefore++; continue; }
    known.add(k);
    await insertContact({ ...c, phone_key: k });
    out.added++;
  }
  if (out.added && /^leads/.test(source)) {
    push.send({ title: `${out.added} new prospect${out.added === 1 ? '' : 's'} from your lead list`, body: 'They\'re on your Today list', url: '/', tag: 'leads' }).catch(() => {});
  }
  res.json(out);
}));

// ── today ───────────────────────────────────────────────────────────────────
// calls with no saved contact (keypad dials) count as roofing
const CALL_TRADE = "COALESCE((SELECT c.trade FROM contacts c WHERE c.id = calls.contact_id), 'roofing')";

app.get('/api/today', wrap(async (req, res) => {
  const s = await settings();
  const { start } = L.todayBounds();
  const t = tradeQ(req);
  const contacts = t ? await db.q('SELECT * FROM contacts WHERE trade = $1', [t]) : await db.q('SELECT * FROM contacts');
  const dialed = t
    ? await db.one(`SELECT COUNT(*)::int AS n FROM calls WHERE direction = 'outbound' AND started_at >= $1 AND ${CALL_TRADE} = $2`, [start.toISOString(), t])
    : await db.one("SELECT COUNT(*)::int AS n FROM calls WHERE direction = 'outbound' AND started_at >= $1", [start.toISOString()]);
  const out = L.todayList(contacts, dialed.n, s.dailyTarget);
  // 2026-11-20: the day's plan from a planning script (time blocks), shown on Today when it's for today
  try {
    const p = JSON.parse((await db.getSetting(`plan:${t || 'roofing'}`, '')) || 'null');
    if (p && p.date === L.dayKey(new Date())) {
      const byId = new Map(contacts.map((c) => [c.id, c]));
      p.items = (p.items || []).filter((it) => byId.has(it.id)).map((it) => {
        const c = byId.get(it.id);
        return { ...it, called: Boolean(c.last_called_at && new Date(c.last_called_at) >= start) };
      });
      out.plan = p;
    }
  } catch (_) { /* a bad plan never breaks Today */ }
  res.json(out);
}));

// PUT /api/plan  { date: 'YYYY-MM-DD', trade, start, end, blocks: [{key,start,end,label,what}], items: [{id, block, at, why}] }
app.put('/api/plan', wrap(async (req, res) => {
  const b = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return bad(res, 'date (YYYY-MM-DD) is required');
  const trade = TRADES.includes(b.trade) ? b.trade : 'roofing';
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 500).map((it) => ({
    id: Number(it.id) || 0, block: String(it.block || '').slice(0, 10), at: String(it.at || '').slice(0, 5), why: String(it.why || '').slice(0, 120),
  })).filter((it) => it.id);
  const blocks = (Array.isArray(b.blocks) ? b.blocks : []).slice(0, 48).map((x) => ({
    key: String(x.key || '').slice(0, 10), start: String(x.start || '').slice(0, 5), end: String(x.end || '').slice(0, 5),
    label: String(x.label || '').slice(0, 40), what: String(x.what || '').slice(0, 200),
  }));
  const plan = { date: b.date, trade, start: String(b.start || '').slice(0, 5), end: String(b.end || '').slice(0, 5), blocks, items, made_at: new Date().toISOString() };
  await db.setSetting(`plan:${trade}`, JSON.stringify(plan));
  res.json({ ok: true, items: items.length, blocks: blocks.length });
}));
app.delete('/api/plan', wrap(async (req, res) => {
  await db.setSetting(`plan:${tradeQ(req) || 'roofing'}`, '');
  res.json({ ok: true });
}));

// ── calls ───────────────────────────────────────────────────────────────────
const SNAP = ['stage', 'tries', 'next_at', 'next_kind', 'next_note', 'leak_at', 'leak_done', 'last_called_at'];

function disposition(b, outcome) {
  const reached = L.REACHED.includes(b.reached) ? b.reached : (outcome === 'Connected' ? '' : 'none');
  const result = L.RESULTS.includes(b.result) ? b.result : 'none';
  return { reached, result, when: b.when || null };
}

app.post('/api/calls', wrap(async (req, res) => {
  const b = req.body || {};
  const phone = String(b.phone || '').trim();
  if (!phone) return bad(res, 'phone is required');
  // "Didn't pick up" on a call the line reported as connected → it was not a pickup
  const outcome = b.reached === 'noanswer' ? 'No Answer' : L.OUTCOMES.includes(b.outcome) ? b.outcome : 'No Answer';
  let contact = b.contact_id ? await db.one('SELECT * FROM contacts WHERE id = $1', [Number(b.contact_id)]) : null;
  if (!contact) {
    const k = L.phoneKey(phone);
    if (k.length >= 10) contact = await db.one('SELECT * FROM contacts WHERE phone_key = $1', [k]);
  }
  const d = disposition(b, outcome);
  const at = b.started_at && !isNaN(new Date(b.started_at)) ? new Date(b.started_at).toISOString() : new Date().toISOString();
  const prev = contact ? JSON.stringify(Object.fromEntries(SNAP.map((k) => [k, contact[k]]))) : '';
  if (b.direction === 'inbound') {
    // the incoming-call webhook already logged this call when it started ringing → update that row
    const recent = await db.q("SELECT id, phone FROM calls WHERE direction = 'inbound' AND outcome <> 'Text' AND duration = 0 AND started_at > now() - interval '15 minutes' ORDER BY id DESC");
    const same = recent.find((r) => L.phoneKey(r.phone) === L.phoneKey(phone));
    if (same) {
      const call = await db.one('UPDATE calls SET outcome = $2, duration = $3, prev = $4, contact_id = COALESCE(contact_id, $5) WHERE id = $1 RETURNING *',
        [same.id, outcome, Math.max(0, Math.round(Number(b.duration) || 0)), prev, contact ? contact.id : null]);
      if (contact && outcome === 'Connected') contact = await updateContact(contact.id, { last_called_at: new Date().toISOString(), next_note: contact.next_note === 'They called you' ? '' : contact.next_note });
      return res.status(201).json({ call, contact });
    }
  }
  const call = await db.one(
    `INSERT INTO calls (contact_id, phone, from_number, direction, outcome, reached, result, duration, notes, started_at, prev)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [contact ? contact.id : null, phone, String(b.from_number || '').replace(/[^\d+]/g, ''),
      b.direction === 'inbound' ? 'inbound' : 'outbound', outcome, d.reached, d.result,
      Math.max(0, Math.round(Number(b.duration) || 0)), String(b.notes || '').trim(), at, prev]
  );
  // A call nobody picked up is settled right away (next try gets scheduled). A picked-up call
  // waits for "what happened" (PATCH) — until then only the last-called time moves.
  if (contact) {
    const fields = outcome === 'Connected' && !b.reached
      ? { last_called_at: at }
      : L.afterCall(contact, { outcome, ...d, at });
    contact = await updateContact(contact.id, fields);
  }
  res.status(201).json({ call, contact });
}));

app.patch('/api/calls/:id', wrap(async (req, res) => {
  const call = await db.one('SELECT * FROM calls WHERE id = $1', [Number(req.params.id) || 0]);
  if (!call) return bad(res, 'Call not found', 404);
  const b = req.body || {};
  // an unanswered call can be relabelled (No Answer → Voicemail / Busy), never turned into a pickup
  // "Didn't pick up" turns a line-reported pickup back into No Answer (nobody actually answered)
  const outcome = b.reached === 'noanswer' ? 'No Answer'
    : call.outcome !== 'Connected' && L.OUTCOMES.includes(b.outcome) && b.outcome !== 'Connected' ? b.outcome : call.outcome;
  const d = disposition({ reached: b.reached ?? call.reached, result: b.result ?? call.result, when: b.when }, outcome);
  const notes = 'notes' in b ? String(b.notes || '').trim() : call.notes;
  const saved = await db.one('UPDATE calls SET outcome = $2, reached = $3, result = $4, notes = $5 WHERE id = $1 RETURNING *', [call.id, outcome, d.reached, d.result, notes]);
  let contact = null;
  if (call.contact_id) {
    const now = await db.one('SELECT * FROM contacts WHERE id = $1', [call.contact_id]);
    if (now) {
      // re-apply the rules to the contact as it was BEFORE this call, so editing twice is safe
      let before = {};
      try { before = JSON.parse(call.prev || '{}'); } catch (_) { before = {}; }
      const fields = L.afterCall({ ...now, ...before }, { outcome, ...d, at: new Date(call.started_at).toISOString() });
      if (notes && b.addToNotes && !String(now.notes || '').includes(notes)) fields.notes = [now.notes, notes].filter(Boolean).join('\n');
      contact = await updateContact(now.id, fields);
    }
  }
  res.json({ call: saved, contact });
}));

// was this outbound call really answered? (SignalWire's call log; other providers → null = trust the browser)
app.get('/api/call-answered', wrap(async (req, res) => {
  const num = String(req.query.phone || ''), since = String(req.query.since || '');
  if (!/^\+\d{8,15}$/.test(num) || isNaN(Date.parse(since))) return res.status(400).json({ error: 'phone and since are required' });
  try { res.json(await phone.answered(num, since)); } catch (e) { res.json(null); }
}));

app.get('/api/calls', wrap(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  res.json(await db.q(
    `SELECT cl.id, cl.contact_id, cl.phone, cl.from_number, cl.direction, cl.outcome, cl.reached, cl.result, cl.duration,
            cl.notes, cl.started_at, c.name AS contact_name, c.company AS contact_company,
            (SELECT r.id FROM recordings r WHERE r.call_id = cl.id LIMIT 1) AS recording_id
       FROM calls cl LEFT JOIN contacts c ON c.id = cl.contact_id
      WHERE $2::text IS NULL OR COALESCE(c.trade, 'roofing') = $2
      ORDER BY cl.started_at DESC, cl.id DESC LIMIT $1`, [limit, tradeQ(req)]));
}));

// 2026-11-17: History tab. Every call ever made, one window of days at a time (the phone works out
// where its days start, so the server only sees two moments), or a search across all of it.
//   ?from=ISO&to=ISO   calls in [from, to)      ?q=text   search name / company / number / notes
// → { calls, olderAt (newest call before `from`, or null = nothing older), firstAt, total }
const HIST_COLS = `cl.id, cl.contact_id, cl.phone, cl.from_number, cl.direction, cl.outcome, cl.reached, cl.result, cl.duration,
            cl.notes, cl.started_at, c.name AS contact_name, c.company AS contact_company,
            (SELECT r.id FROM recordings r WHERE r.call_id = cl.id LIMIT 1) AS recording_id`;
const HIST_FROM = "FROM calls cl LEFT JOIN contacts c ON c.id = cl.contact_id WHERE ($1::text IS NULL OR COALESCE(c.trade, 'roofing') = $1)";
const isoOr = (s, dflt) => { const d = new Date(String(s || '')); return isNaN(d) ? dflt : d.toISOString(); };
app.get('/api/history', wrap(async (req, res) => {
  const t = tradeQ(req);
  const span = await db.one(`SELECT MIN(cl.started_at) AS first, COUNT(*)::int AS n ${HIST_FROM}`, [t]);
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q) {
    const like = '%' + q.toLowerCase().replace(/[%_\\]/g, (m) => '\\' + m) + '%';
    const digits = q.replace(/\D/g, '');
    const calls = await db.q(
      `SELECT ${HIST_COLS} ${HIST_FROM}
         AND (LOWER(COALESCE(c.name, '')) LIKE $2 OR LOWER(COALESCE(c.company, '')) LIKE $2 OR LOWER(COALESCE(cl.notes, '')) LIKE $2
              OR ($3 <> '' AND regexp_replace(cl.phone, '\\D', '', 'g') LIKE '%' || $3 || '%'))
       ORDER BY cl.started_at DESC, cl.id DESC LIMIT 300`, [t, like, digits.length >= 3 ? digits : '']);
    return res.json({ calls, olderAt: null, firstAt: span.first, total: span.n, search: true, capped: calls.length === 300 });
  }
  const to = isoOr(req.query.to, new Date(Date.now() + 86400000).toISOString());
  const from = isoOr(req.query.from, new Date(Date.parse(to) - 14 * 86400000).toISOString());
  const calls = await db.q(`SELECT ${HIST_COLS} ${HIST_FROM} AND cl.started_at >= $2 AND cl.started_at < $3 ORDER BY cl.started_at DESC, cl.id DESC LIMIT 2000`, [t, from, to]);
  const older = await db.one(`SELECT MAX(cl.started_at) AS at ${HIST_FROM} AND cl.started_at < $2`, [t, from]);
  res.json({ calls, olderAt: older ? older.at : null, firstAt: span.first, total: span.n });
}));

app.get('/api/stats', wrap(async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 90);
  const t = tradeQ(req);
  const calls = await db.q(`SELECT direction, outcome, reached, result, duration, from_number, started_at FROM calls WHERE $1::text IS NULL OR ${CALL_TRADE} = $1`, [t]);
  const contacts = await db.q('SELECT stage, leak_at FROM contacts WHERE $1::text IS NULL OR trade = $1', [t]);
  const s = await settings();
  res.json({ ...L.stats(calls, contacts, days), ownerGoal: s.ownerGoal, dailyTarget: s.dailyTarget });
}));

// ── recordings (stored in the database, so they survive a hosted restart) ───
const MIME = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg']);

app.post('/api/recordings', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '40mb' }), wrap(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length < 100) return bad(res, 'No audio received');
  const mime = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (!MIME.has(mime)) return bad(res, `Unsupported audio type ${mime}`, 415);
  let m = {};
  try { m = JSON.parse(String(req.headers['x-rec-meta'] || '{}')) || {}; } catch (_) { m = {}; }
  const row = await db.one(
    `INSERT INTO recordings (call_id, contact_id, phone, started_at, duration, mime, bytes, consent, audio)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, call_id, contact_id, started_at, duration, bytes`,
    [Number(m.call_id) || null, Number(m.contact_id) || null, String(m.phone || '').slice(0, 30),
      m.started_at && !isNaN(new Date(m.started_at)) ? new Date(m.started_at).toISOString() : new Date().toISOString(),
      Math.max(0, Math.round(Number(m.duration) || 0)), mime, req.body.length, String(m.consent || '').slice(0, 20), req.body]
  );
  res.status(201).json(row);
}));

app.patch('/api/recordings/:id', wrap(async (req, res) => {
  const callId = Number(req.body && req.body.call_id) || null;
  const row = await db.one('UPDATE recordings SET call_id = $2 WHERE id = $1 RETURNING id, call_id', [Number(req.params.id) || 0, callId]);
  if (!row) return bad(res, 'Recording not found', 404);
  res.json(row);
}));

app.get('/api/recordings/:id/audio', wrap(async (req, res) => {
  const r = await db.one('SELECT mime, audio FROM recordings WHERE id = $1', [Number(req.params.id) || 0]);
  if (!r || !r.audio) return bad(res, 'Recording not found', 404);
  const buf = Buffer.from(r.audio);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', r.mime);
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
    if (start >= buf.length || start > end) return res.status(416).setHeader('Content-Range', `bytes */${buf.length}`).end();
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${buf.length}`);
    return res.end(buf.subarray(start, end + 1));
  }
  res.setHeader('Content-Length', buf.length);
  res.end(buf);
}));

// ── settings ────────────────────────────────────────────────────────────────
app.get('/api/settings', wrap(async (_req, res) => res.json(await settings())));

app.put('/api/settings', wrap(async (req, res) => {
  const b = req.body || {};
  if ('callerIds' in b) await db.setSetting('caller_ids', (Array.isArray(b.callerIds) ? b.callerIds : String(b.callerIds).split(/[\s,;]+/)).join(','));
  if ('dailyTarget' in b) await db.setSetting('daily_target', Math.max(1, parseInt(b.dailyTarget, 10) || 30));
  if ('ownerGoal' in b) await db.setSetting('owner_goal', Math.max(1, parseInt(b.ownerGoal, 10) || 30));
  if ('recordMode' in b) await db.setSetting('record_mode', b.recordMode);
  if ('previewSecs' in b) await db.setSetting('preview_secs', Math.min(30, Math.max(0, parseInt(b.previewSecs, 10) || 0)));
  if ('script' in b) await db.setSetting('script', String(b.script || '').slice(0, 20000));
  if ('greeting' in b) await db.setSetting('greeting', String(b.greeting || '').slice(0, 600));
  if ('ringSeconds' in b) await db.setSetting('ring_seconds', Math.min(45, Math.max(8, parseInt(b.ringSeconds, 10) || 20)));
  res.json(await settings());
}));

// ── notifications ───────────────────────────────────────────────────────────
app.get('/api/push/key', wrap(async (_req, res) => res.json({ key: await push.publicKey(), devices: await push.count() })));
app.post('/api/push/subscribe', wrap(async (req, res) => { await push.subscribe(req.body); res.json({ ok: true, devices: await push.count() }); }));
app.post('/api/push/unsubscribe', wrap(async (req, res) => { await push.unsubscribe(String((req.body || {}).endpoint || '')); res.json({ ok: true }); }));
app.post('/api/push/test', wrap(async (_req, res) => res.json({ sent: await push.send({ title: 'Notifications are on', body: 'You\'ll hear about call-backs, Meetings, missed calls and voicemails.', url: '/', tag: 'test' }) })));

// ── incoming calls: point the SignalWire numbers at this app ─────────────────
app.post('/api/phone/inbound-setup', wrap(async (req, res) => {
  if (!phone.inbound()) return bad(res, `Incoming calls are SignalWire-only for now (you're on ${phone.label()}).`);
  if (!/^https:/.test(inbound.base(req))) return bad(res, 'Do this from the online app (https), not the laptop copy.');
  try {
    const ringTo = await phone.signalwire.subscriberAddress();
    const numbers = await phone.signalwire.routeNumbersTo(inbound.hook(req, 'inbound'), inbound.hook(req, 'sms'));
    res.json({ ok: true, numbers, ringTo });
  } catch (e) { bad(res, e.message, 502); }
}));

// ── front end ───────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    if (file.endsWith('.webmanifest')) res.type('application/manifest+json');
    // the shell must never be served stale, or a fix won't reach the phone until much later
    if (/\.(html|js|css)$/.test(file) || file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3100;
  db.ready().then(() => {
    app.listen(PORT, () => console.error(`\n  Softphone CRM -> http://localhost:${PORT}\n`));
    // reminders every minute while the server is awake (cron-job.org hitting /sw/tick keeps it awake)
    setInterval(() => push.tick().catch((e) => console.error('[tick]', e.message)), 60 * 1000);
  }).catch((e) => { console.error('[db] could not start:', e); process.exit(1); });
}

module.exports = app;
