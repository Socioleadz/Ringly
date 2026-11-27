'use strict';

/**
 * Telnyx — the browser uses the Telnyx WebRTC SDK with a ~24 h login token this server mints from
 * your API key. The API key never reaches the browser. No webhook needed: calls go
 * browser → your Credential Connection → Outbound Voice Profile → the number.
 *
 *   TELNYX_API_KEY         KEY… (Portal → API Keys)
 *   TELNYX_CONNECTION_ID   the id of a "Credentials" SIP connection with an Outbound Voice Profile
 *   TELNYX_CALLER_ID       your Telnyx number(s) on that connection, +1XXXXXXXXXX
 *
 * The app creates one telephony credential under the connection the first time and remembers it
 * (saved in the database, so it survives restarts on Render).
 */

const db = require('./db');

const SDK_URL = 'https://cdn.jsdelivr.net/npm/@telnyx/webrtc@2/lib/bundle.js';
const env = (k) => String(process.env[k] || '').trim();

function configured() {
  return Boolean(env('TELNYX_API_KEY') && env('TELNYX_CONNECTION_ID'));
}

async function tx(method, path, body) {
  const res = await fetch((process.env.TELNYX_API_BASE || 'https://api.telnyx.com/v2') + path, {
    method,
    headers: { Authorization: `Bearer ${env('TELNYX_API_KEY')}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* the token endpoint answers in plain text */ }
  if (!res.ok) {
    const e = new Error((json && json.errors && json.errors[0] && (json.errors[0].detail || json.errors[0].title)) || text || `HTTP ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return { json, text };
}

async function credentialId() {
  const saved = await db.getSetting('telnyx_credential_id', '');
  if (saved) {
    try { await tx('GET', `/telephony_credentials/${encodeURIComponent(saved)}`); return saved; } catch (e) { if (e.status !== 404) throw e; }
  }
  const { json } = await tx('POST', '/telephony_credentials', { connection_id: env('TELNYX_CONNECTION_ID'), name: 'durcall' });
  const id = json && json.data && json.data.id;
  if (!id) throw new Error('Telnyx did not return a credential id');
  await db.setSetting('telnyx_credential_id', id);
  return id;
}

async function token() {
  if (!configured()) {
    const e = new Error('Telnyx is not set up on the server yet (TELNYX_API_KEY / TELNYX_CONNECTION_ID).');
    e.status = 503;
    throw e;
  }
  try {
    const id = await credentialId();
    const { json, text } = await tx('POST', `/telephony_credentials/${encodeURIComponent(id)}/token`);
    const t = (json && typeof json.data === 'string' && json.data) || (text && text.trim());
    if (!t || !t.startsWith('ey')) throw new Error('Telnyx did not return a valid login token');
    return { token: t, expiresAt: Date.now() + 20 * 3600 * 1000 };
  } catch (e) {
    const err = new Error(`Telnyx: ${e.status === 401 ? 'the API key was rejected.' : e.status === 404 ? 'no connection with that Connection ID.' : e.message}`);
    err.status = e.status === 401 ? 401 : (e.status || 502);
    throw err;
  }
}

/** numbers on the Telnyx account (for the Settings screen) */
async function listNumbers() {
  if (!configured()) return [];
  const { json } = await tx('GET', '/phone_numbers?page[size]=50');
  return ((json && json.data) || []).map((n) => ({ id: n.id, number: n.phone_number, name: n.connection_name || '' }));
}

module.exports = { configured, token, listNumbers, SDK_URL, answered: null, browserOptions: () => ({}) };
