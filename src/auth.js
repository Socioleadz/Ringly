'use strict';

/**
 * One-person login. The app can place real (paid) calls, so every /api route needs either:
 *   • the session cookie you get by typing APP_PASSWORD on the login screen (lasts 60 days), or
 *   • the header  x-api-key: <APP_API_KEY>  (for your own scripts)
 *
 * No APP_PASSWORD set → only the computer running the app may use it (handy on the laptop);
 * anything arriving through a proxy/tunnel/host is refused, so a hosted copy is never left open.
 */

const crypto = require('crypto');

const COOKIE = 'sp_session';
const MAX_AGE_S = 60 * 24 * 3600;

const password = () => String(process.env.APP_PASSWORD || '');
const secret = () => String(process.env.APP_SECRET || '') || crypto.createHash('sha256').update('sp:' + password()).digest('hex');

function sign(exp) {
  return crypto.createHmac('sha256', secret()).update(String(exp)).digest('hex');
}

function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function readCookie(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : '';
}

function isLocal(req) {
  const ip = String(req.socket.remoteAddress || '').replace('::ffff:', '');
  const proxied = Boolean(req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']);
  return !proxied && (ip === '127.0.0.1' || ip === '::1');
}

function validSession(req) {
  const [exp, sig] = readCookie(req).split('.');
  return Boolean(exp && sig && Number(exp) > Date.now() / 1000 && same(sig, sign(exp)));
}

function allowed(req) {
  const key = String(process.env.APP_API_KEY || '');
  if (key && req.headers['x-api-key'] && same(req.headers['x-api-key'], key)) return true;
  if (!password()) return isLocal(req);
  return validSession(req);
}

function guard(req, res, next) {
  if (allowed(req)) return next();
  res.status(401).json({ error: password() ? 'Please sign in.' : 'Set APP_PASSWORD to use the app from other devices.' });
}

// a few wrong passwords per address per 15 minutes, then a pause
const fails = new Map();
function tooMany(ip) {
  const now = Date.now();
  const f = (fails.get(ip) || []).filter((t) => now - t < 15 * 60000);
  fails.set(ip, f);
  return f.length >= 8;
}

function login(req, res) {
  const ip = req.ip || 'x';
  if (!password()) return res.status(400).json({ error: 'No APP_PASSWORD is set on the server.' });
  if (tooMany(ip)) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
  if (!same(String((req.body && req.body.password) || ''), password())) {
    fails.get(ip).push(Date.now());
    return res.status(401).json({ error: 'Wrong password.' });
  }
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_S;
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}${secure}`);
  res.json({ ok: true });
}

function logout(_req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
}

module.exports = { guard, login, logout, allowed, needsPassword: () => Boolean(password()) };
