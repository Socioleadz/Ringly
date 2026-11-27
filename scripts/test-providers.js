'use strict';
// Twilio + Telnyx + provider switch, against fake phone-company APIs (no real calls, no accounts):
//   npm run test:providers
process.env.PGLITE_DIR = 'memory://';
process.env.ENV_PATH = '/nonexistent';
delete process.env.DATABASE_URL;
process.env.APP_PASSWORD = 'test-pass';
process.env.APP_API_KEY = 'test-key';
for (const k of Object.keys(process.env)) if (/^(SIGNALWIRE|TWILIO|TELNYX)_|^PROVIDER$/.test(k)) delete process.env[k];

const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const db = require('../src/db');
const phone = require('../src/phone');
const app = require('../server');

const ok = (m) => console.log('  ✓', m);
const listen = (handler) => new Promise((r) => { const s = http.createServer(handler).listen(0, () => r(s)); });
const body = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });

(async () => {
  await db.ready();
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = (method, url, b, form) => fetch(base + url, {
    method,
    headers: { 'x-api-key': 'test-key', ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : { 'Content-Type': 'application/json' }) },
    body: form ? new URLSearchParams(b).toString() : b ? JSON.stringify(b) : undefined,
  });

  // ── provider switch ──
  assert.strictEqual(phone.name(), 'signalwire'); ok('nothing set → SignalWire (the default)');
  process.env.TELNYX_API_KEY = 'KEYtest'; process.env.TELNYX_CONNECTION_ID = '123';
  assert.strictEqual(phone.name(), 'telnyx'); ok('only Telnyx keys filled in → Telnyx picked by itself');
  process.env.PROVIDER = 'twilio';
  assert.strictEqual(phone.name(), 'twilio'); ok('PROVIDER=twilio wins');
  process.env.PROVIDER = 'nonsense';
  assert.strictEqual(phone.name(), 'telnyx'); ok('unknown PROVIDER → falls back to the one with keys');

  // ── Twilio ──
  process.env.PROVIDER = 'twilio';
  process.env.TWILIO_ACCOUNT_SID = 'AC' + 'a'.repeat(32);
  process.env.TWILIO_API_KEY = 'SK' + 'b'.repeat(32);
  process.env.TWILIO_API_SECRET = 'secret123';
  process.env.TWILIO_TWIML_APP_SID = 'AP' + 'c'.repeat(32);
  process.env.TWILIO_CALLER_ID = '+12125550100';
  let r = await (await api('GET', '/api/token')).json();
  const [h, p, sig] = r.token.split('.');
  assert.strictEqual(crypto.createHmac('sha256', 'secret123').update(`${h}.${p}`).digest('base64url'), sig);
  const hdr = JSON.parse(Buffer.from(h, 'base64url')), pay = JSON.parse(Buffer.from(p, 'base64url'));
  assert.strictEqual(hdr.cty, 'twilio-fpa;v=1');
  assert.strictEqual(pay.iss, process.env.TWILIO_API_KEY); assert.strictEqual(pay.sub, process.env.TWILIO_ACCOUNT_SID);
  assert.strictEqual(pay.grants.voice.outgoing.application_sid, process.env.TWILIO_TWIML_APP_SID);
  assert.ok(pay.exp - pay.iat === 3600 && r.expiresAt > Date.now());
  assert.ok(!r.token.includes('secret123')); ok('Twilio token: signed with the API secret, secret never sent');

  const cfg = await (await api('GET', '/api/config')).json();
  assert.strictEqual(cfg.provider, 'twilio'); assert.strictEqual(cfg.phoneReady, true); assert.strictEqual(cfg.inbound, false);
  assert.ok(/\/sw\/twilio-voice\?k=[0-9a-f]{32}$/.test(cfg.twilioVoiceUrl)); assert.ok(/twilio\.min\.js$/.test(cfg.sdkUrl));
  assert.deepStrictEqual(cfg.callerIds, ['+12125550100']); ok('config: Twilio SDK, Voice URL with key, caller ID from TWILIO_CALLER_ID');

  const voice = cfg.twilioVoiceUrl.replace(/^https?:\/\/[^/]+/, '');
  let x = await (await api('POST', voice, { To: '+13125550177', CallerId: '+12125550100' }, true)).text();
  assert.ok(x.includes('<Dial callerId="+12125550100" answerOnBridge="true"><Number>+13125550177</Number></Dial>')); ok('Voice URL dials the number from your caller ID');
  x = await (await api('POST', voice, { To: '+13125550177', CallerId: '+19999999999' }, true)).text();
  assert.ok(x.includes('callerId="+12125550100"')); ok('a caller ID that is not yours is replaced with yours');
  x = await (await api('POST', voice, { To: '<Hack>', CallerId: '' }, true)).text();
  assert.ok(x.includes('<Say>') && !x.includes('<Dial')); ok('a bad number is refused');
  assert.strictEqual((await api('POST', '/sw/twilio-voice', { To: '+13125550177' }, true)).status, 403); ok('Voice URL without the key → 403');

  const twFake = await listen(async (req, res) => {
    const want = 'Basic ' + Buffer.from(`${process.env.TWILIO_API_KEY}:secret123`).toString('base64');
    if (req.headers.authorization !== want) { res.writeHead(401); return res.end('{}'); }
    assert.ok(req.url.startsWith(`/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/IncomingPhoneNumbers.json`));
    res.end(JSON.stringify({ incoming_phone_numbers: [{ sid: 'PN1', phone_number: '+12125550100', friendly_name: 'Main' }] }));
  });
  process.env.TWILIO_API_BASE = `http://127.0.0.1:${twFake.address().port}`;
  r = await (await api('GET', '/api/numbers')).json();
  assert.deepStrictEqual(r, [{ id: 'PN1', number: '+12125550100', name: 'Main' }]); ok('"Fill in from my Twilio account" lists the numbers');
  assert.strictEqual((await api('POST', '/api/phone/inbound-setup')).status, 400); ok('incoming-call setup says SignalWire-only on Twilio');
  assert.strictEqual(await (await api('GET', `/api/call-answered?phone=%2B13125550177&since=${encodeURIComponent(new Date().toISOString())}`)).json(), null);
  ok('answered-check → null on Twilio (the browser decides)');

  // ── Telnyx ──
  process.env.PROVIDER = 'telnyx';
  process.env.TELNYX_CALLER_ID = '+15125550100';
  let created = 0, tokens = 0;
  const txFake = await listen(async (req, res) => {
    if (req.headers.authorization !== 'Bearer KEYtest') { res.writeHead(401); return res.end(JSON.stringify({ errors: [{ detail: 'bad key' }] })); }
    const b = await body(req);
    if (req.method === 'POST' && req.url === '/telephony_credentials') {
      assert.strictEqual(JSON.parse(b).connection_id, '123'); created++;
      return res.end(JSON.stringify({ data: { id: 'cred-1' } }));
    }
    if (req.method === 'GET' && req.url === '/telephony_credentials/cred-1') return res.end(JSON.stringify({ data: { id: 'cred-1' } }));
    if (req.method === 'POST' && req.url === '/telephony_credentials/cred-1/token') { tokens++; res.setHeader('Content-Type', 'text/plain'); return res.end('eyJfake.token.sig'); }
    if (req.method === 'GET' && req.url.startsWith('/phone_numbers')) return res.end(JSON.stringify({ data: [{ id: 'n1', phone_number: '+15125550100', connection_name: 'durcall' }] }));
    res.writeHead(404); res.end('{}');
  });
  process.env.TELNYX_API_BASE = `http://127.0.0.1:${txFake.address().port}`;
  r = await (await api('GET', '/api/token')).json();
  assert.strictEqual(r.token, 'eyJfake.token.sig'); assert.ok(r.expiresAt > Date.now());
  await api('GET', '/api/token');
  assert.strictEqual(created, 1); assert.strictEqual(tokens, 2);
  assert.strictEqual(await db.getSetting('telnyx_credential_id', ''), 'cred-1'); ok('Telnyx token: one credential made, saved in the database, reused');
  const tcfg = await (await api('GET', '/api/config')).json();
  assert.strictEqual(tcfg.provider, 'telnyx'); assert.strictEqual(tcfg.twilioVoiceUrl, ''); assert.ok(/@telnyx\/webrtc/.test(tcfg.sdkUrl)); ok('config: Telnyx SDK, no Voice URL');
  r = await (await api('GET', '/api/numbers')).json();
  assert.strictEqual(r[0].number, '+15125550100'); ok('"Fill in from my Telnyx account" lists the numbers');
  process.env.TELNYX_API_KEY = 'wrong';
  const bad = await api('GET', '/api/token');
  assert.strictEqual(bad.status, 401); assert.ok(/API key was rejected/.test((await bad.json()).error)); ok('wrong Telnyx key → clear message');

  // ── not set up ──
  process.env.PROVIDER = 'twilio'; delete process.env.TWILIO_API_SECRET;
  const ns = await api('GET', '/api/token');
  assert.strictEqual(ns.status, 503); ok('missing Twilio keys → "not set up yet"');

  [server, twFake, txFake].forEach((s) => s.close());
  console.log('\nAll provider tests passed.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
