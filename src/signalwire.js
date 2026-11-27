'use strict';

/**
 * SignalWire — the browser signs in as one "Subscriber" with a short-lived token (2 h) that this
 * server mints using the Project ID + API token. The secrets never reach the browser.
 * Adapted from softphone/src/signalwire.claude.js; settings come from environment variables only.
 *
 *   SIGNALWIRE_SPACE        your-space  or  your-space.signalwire.com
 *   SIGNALWIRE_PROJECT_ID
 *   SIGNALWIRE_API_TOKEN
 *   SIGNALWIRE_SUBSCRIBER   the Subscriber's reference (created automatically on first use)
 */

// Pinned browser SDK (4.0.0-rc.4) — the same build the first real calls were made with.
const SDK_URL = 'https://esm.sh/@signalwire/js@4.0.0-rc.4';
const TOKEN_TTL_S = 2 * 3600;

const env = (k) => String(process.env[k] || '').trim();

function host() {
  let h = env('SIGNALWIRE_SPACE').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (h && !h.includes('.')) h += '.signalwire.com';
  return h;
}

function configured() {
  return Boolean(host() && env('SIGNALWIRE_PROJECT_ID') && env('SIGNALWIRE_API_TOKEN'));
}

async function sw(method, path, body) {
  const auth = Buffer.from(`${env('SIGNALWIRE_PROJECT_ID')}:${env('SIGNALWIRE_API_TOKEN')}`).toString('base64');
  const res = await fetch((process.env.SIGNALWIRE_API_BASE || `https://${host()}`) + path, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = (json && json.errors && json.errors[0] && (json.errors[0].message || json.errors[0].detail)) ||
      (json && (json.error || json.message)) || `HTTP ${res.status}`;
    const err = new Error(detail);
    err.status = res.status;
    err.code = (json && json.errors && json.errors[0] && json.errors[0].code) || '';
    throw err;
  }
  return json || {};
}

async function mint(reference) {
  const expire_at = Math.floor(Date.now() / 1000) + TOKEN_TTL_S;
  const json = await sw('POST', '/api/fabric/subscribers/tokens', { reference, expire_at, display_name: 'Softphone' });
  if (!json.token) throw new Error('SignalWire did not return a token');
  return { token: json.token, expiresAt: expire_at * 1000 };
}

async function token() {
  if (!configured()) {
    const e = new Error('SignalWire is not set up on the server yet (SIGNALWIRE_SPACE / PROJECT_ID / API_TOKEN).');
    e.status = 503;
    throw e;
  }
  const ref = env('SIGNALWIRE_SUBSCRIBER') || 'coldcall-softphone@example.com';
  try {
    try {
      return await mint(ref);
    } catch (e) {
      if (e.status !== 404 && e.status !== 422) throw e;
      if (e.code === 'insufficient_balance') throw e; // a 422 that isn't "no such Subscriber"
      // first run: the Subscriber doesn't exist yet → create it, then retry once
      try {
        await sw('POST', '/api/fabric/resources/subscribers', { email: ref, display_name: 'Softphone' });
      } catch (e2) {
        if (/unique/i.test(e2.message)) throw e; // it already exists → the first error is the real one
        throw e2;
      }
      return await mint(ref);
    }
  } catch (e) {
    const msg = e.status === 401 || e.status === 403
      ? 'SignalWire rejected the Project ID / API token.'
      : e.code === 'insufficient_balance'
        ? 'your SignalWire balance is empty. Add funds in the SignalWire dashboard (Billing), then reopen the app.'
        : e.message;
    const err = new Error(`SignalWire: ${msg}`);
    err.status = e.status === 401 || e.status === 403 ? 401 : (e.status || 502);
    throw err;
  }
}

/** where incoming calls ring: the app's Subscriber, e.g. /private/coldcall-softphone?channel=audio */
let addrCache = null;
async function subscriberAddress() {
  if (process.env.SIGNALWIRE_RING_ADDRESS) return process.env.SIGNALWIRE_RING_ADDRESS;
  if (addrCache) return addrCache;
  const ref = env('SIGNALWIRE_SUBSCRIBER') || 'coldcall-softphone@example.com';
  const list = await sw('GET', '/api/fabric/resources/subscribers');
  const me = (list.data || []).find((s) => (s.subscriber && s.subscriber.email) === ref);
  if (!me) throw new Error(`No SignalWire Subscriber "${ref}" yet — open the app once so it gets created`);
  const a = await sw('GET', `/api/fabric/resources/${me.id}/addresses`);
  const first = (a.data || [])[0];
  const audio = first && first.channels && first.channels.audio;
  if (!audio) throw new Error('The Subscriber has no audio address');
  addrCache = audio;
  return audio;
}

/** point every number on the account at our incoming-call script */
async function routeNumbersTo(url, smsUrl) {
  const list = await sw('GET', '/api/relay/rest/phone_numbers?page_size=50');
  const done = [];
  for (const n of list.data || []) {
    const texts = smsUrl ? { message_handler: 'laml_webhooks', message_request_url: smsUrl, message_request_method: 'POST' } : {};
    // 2026-11-17: SignalWire now refuses this update without `name` ("Name is required"); keep the number's own name
    await sw('PUT', `/api/relay/rest/phone_numbers/${n.id}`, { name: n.name || n.number, call_handler: 'relay_script', call_relay_script_url: url, ...texts });
    done.push(n.number);
  }
  return done;
}

/** fetch a voicemail file from SignalWire (their recording links need the project login) */
async function download(url) {
  const auth = Buffer.from(`${env('SIGNALWIRE_PROJECT_ID')}:${env('SIGNALWIRE_API_TOKEN')}`).toString('base64');
  const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
  if (!res.ok) throw new Error(`recording download failed: HTTP ${res.status}`);
  return { mime: (res.headers.get('content-type') || 'audio/mpeg').split(';')[0], buf: Buffer.from(await res.arrayBuffer()) };
}

/** numbers on the SignalWire account (for the Settings screen) */
async function listNumbers() {
  if (!configured()) return [];
  const json = await sw('GET', '/api/relay/rest/phone_numbers?page_size=50');
  return (json.data || []).map((n) => ({ id: n.id, number: n.number, name: n.name || '' }));
}

/**
 * 2026-11-25: did the person actually pick up? The browser marks a call "connected" as soon as its
 * leg reaches SignalWire (while it is still ringing), so unanswered calls were saved as "Connected 1s".
 * SignalWire's call log knows: the phone-network leg has billing_ms only when someone answered.
 * Read-only GET, costs nothing. Returns { answered: bool, seconds } or null when the log has no leg yet.
 */
async function answered(phone, sinceIso) {
  if (!configured()) return null;
  const since = new Date(new Date(sinceIso).getTime() - 15000).toISOString();
  for (let i = 0; i < 3; i++) {
    const json = await sw('GET', `/api/voice/logs?page_size=200&created_after=${encodeURIComponent(since)}`);
    const legs = (json.data || []).filter((r) => r.type === 'relay_pstn_call' && r.direction === 'outbound' && r.to === phone)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const leg = legs[0];
    if (leg && leg.status === 'ended') {
      const ms = Number(leg.billing_ms) || 0;
      return { answered: ms > 0 || Number(leg.charge) > 0, seconds: Math.round(ms / 1000) };
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return null;
}

module.exports = { token, configured, listNumbers, subscriberAddress, routeNumbersTo, download, answered, SDK_URL };
