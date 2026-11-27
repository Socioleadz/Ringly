'use strict';

/**
 * Twilio — the browser uses the Twilio Voice JS SDK with a 1-hour access token this server signs
 * with your API key. The API secret never reaches the browser.
 *
 *   TWILIO_ACCOUNT_SID     AC…  (Console → Account info)
 *   TWILIO_API_KEY         SK…  (Console → API keys & tokens → create a Standard key)
 *   TWILIO_API_SECRET      the secret shown once when you create that key
 *   TWILIO_TWIML_APP_SID   AP…  (a TwiML App whose Voice URL = the "Twilio Voice URL" shown in Settings)
 *   TWILIO_CALLER_ID       your Twilio number(s), +1XXXXXXXXXX
 *   TWILIO_EDGE            optional, e.g. ashburn, dublin, sydney (blank = Twilio picks)
 *
 * How a call flows: browser → Twilio → POST /sw/twilio-voice on this app → TwiML <Dial> to the number.
 * So Twilio mode needs the app online (https), e.g. on Render.
 */

const crypto = require('crypto');

const SDK_URL = 'https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2/dist/twilio.min.js';
const TOKEN_TTL_S = 3600;
const env = (k) => String(process.env[k] || '').trim();

function configured() {
  return Boolean(env('TWILIO_ACCOUNT_SID') && env('TWILIO_API_KEY') && env('TWILIO_API_SECRET') && env('TWILIO_TWIML_APP_SID'));
}

const b64u = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

/** a Twilio Voice access token (a signed JWT) — same format as Twilio's own helper library makes */
function sign(now = Math.floor(Date.now() / 1000)) {
  const key = env('TWILIO_API_KEY');
  const header = { typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' };
  const payload = {
    jti: `${key}-${now}`, iss: key, sub: env('TWILIO_ACCOUNT_SID'), iat: now, nbf: now, exp: now + TOKEN_TTL_S,
    grants: { identity: 'durcall', voice: { outgoing: { application_sid: env('TWILIO_TWIML_APP_SID') } } },
  };
  const body = `${b64u(header)}.${b64u(payload)}`;
  const sig = crypto.createHmac('sha256', env('TWILIO_API_SECRET')).update(body).digest('base64url');
  return { token: `${body}.${sig}`, expiresAt: (now + TOKEN_TTL_S) * 1000 };
}

async function token() {
  if (!configured()) {
    const e = new Error('Twilio is not set up on the server yet (TWILIO_ACCOUNT_SID / API_KEY / API_SECRET / TWIML_APP_SID).');
    e.status = 503;
    throw e;
  }
  if (!/^AC[0-9a-f]{32}$/i.test(env('TWILIO_ACCOUNT_SID'))) {
    const e = new Error('Twilio: the Account SID should be AC followed by 32 letters/numbers.');
    e.status = 400;
    throw e;
  }
  return sign();
}

async function tw(path) {
  const auth = Buffer.from(`${env('TWILIO_API_KEY')}:${env('TWILIO_API_SECRET')}`).toString('base64');
  const base = process.env.TWILIO_API_BASE || 'https://api.twilio.com';
  const res = await fetch(`${base}/2010-04-01/Accounts/${env('TWILIO_ACCOUNT_SID')}${path}`, { headers: { Authorization: `Basic ${auth}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(res.status === 401 ? 'Twilio rejected the API key / secret.' : (json.message || `HTTP ${res.status}`));
    e.status = res.status;
    throw e;
  }
  return json;
}

/** numbers on the Twilio account (for the Settings screen) */
async function listNumbers() {
  if (!configured()) return [];
  const json = await tw('/IncomingPhoneNumbers.json?PageSize=50');
  return (json.incoming_phone_numbers || []).map((n) => ({ id: n.sid, number: n.phone_number, name: n.friendly_name || '' }));
}

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

/** TwiML for the browser's call: dial the number from one of your caller IDs */
function voiceTwiml(to, callerId, allowedIds) {
  const dest = String(to || '').replace(/[^\d+]/g, '');
  const ids = allowedIds || [];
  const from = ids.includes(String(callerId || '')) ? callerId : ids[0];
  if (!/^\+\d{8,15}$/.test(dest)) return '<?xml version="1.0" encoding="UTF-8"?><Response><Say>That number is not valid.</Say></Response>';
  if (!from) return '<?xml version="1.0" encoding="UTF-8"?><Response><Say>No caller ID is set up in the app.</Say></Response>';
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xml(from)}" answerOnBridge="true"><Number>${xml(dest)}</Number></Dial></Response>`;
}

/** extra options the browser SDK needs */
const browserOptions = () => ({ edge: env('TWILIO_EDGE') || null });

module.exports = { configured, token, listNumbers, voiceTwiml, browserOptions, sign, SDK_URL, answered: null };
