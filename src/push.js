'use strict';

/**
 * Notifications (Web Push) — works on Android, laptops, and iPhones on iOS 16.4+ once the app is
 * added to the home screen.
 *
 *   publicKey()                     the key the browser needs to subscribe
 *   subscribe(sub) / unsubscribe()  remember / forget a device
 *   send({ title, body, url, tag }) to every device; dead subscriptions are dropped
 *   tick()                          sends due reminders (call-backs, Leak Checks); run every minute
 *
 * The signing keys (VAPID) are made on first use and kept in the settings table, so nothing has
 * to be configured on the host.
 */

const webpush = require('web-push');
const db = require('./db');
const { USER_TZ } = require('./logic');

let keys = null;
async function vapid() {
  if (keys) return keys;
  let pub = await db.getSetting('vapid_public');
  let priv = await db.getSetting('vapid_private');
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    pub = k.publicKey; priv = k.privateKey;
    await db.setSetting('vapid_public', pub);
    await db.setSetting('vapid_private', priv);
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:dialer@example.com', pub, priv);
  keys = { pub, priv };
  return keys;
}

async function publicKey() {
  return (await vapid()).pub;
}

async function subscribe(sub) {
  if (!sub || !sub.endpoint || !sub.keys) throw new Error('bad subscription');
  await db.q(
    `INSERT INTO push_subs (endpoint, keys) VALUES ($1, $2)
     ON CONFLICT (endpoint) DO UPDATE SET keys = EXCLUDED.keys`,
    [sub.endpoint, JSON.stringify(sub.keys)]
  );
}

async function unsubscribe(endpoint) {
  await db.q('DELETE FROM push_subs WHERE endpoint = $1', [endpoint]);
}

async function count() {
  return (await db.one('SELECT COUNT(*)::int AS n FROM push_subs')).n;
}

/** send to every device; returns how many got it */
async function send(msg) {
  await vapid();
  const subs = await db.q('SELECT endpoint, keys FROM push_subs');
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, JSON.stringify(msg), { TTL: 3600 });
      ok++;
    } catch (e) {
      // 404/410 = the device turned notifications off or the app was removed
      if (e.statusCode === 404 || e.statusCode === 410) await unsubscribe(s.endpoint);
      else console.error('[push]', e.statusCode || '', e.message);
    }
  }
  return ok;
}

/** send once per key (a reminder never repeats, even if tick runs twice) */
async function sendOnce(key, msg) {
  const fresh = await db.one('INSERT INTO notified (key) VALUES ($1) ON CONFLICT (key) DO NOTHING RETURNING key', [key]);
  if (!fresh) return false;
  await send(msg);
  return true;
}

const who = (c) => c.name || c.company || c.phone;

/** due reminders: call-backs at their time, Leak Checks 15 minutes ahead */
async function tick(now = new Date()) {
  if (!(await count())) return 0;
  const soon = new Date(now.getTime() + 60 * 1000).toISOString();
  const late = new Date(now.getTime() - 30 * 60 * 1000).toISOString(); // don't nag about old ones
  let sent = 0;
  const callbacks = await db.q(
    `SELECT id, name, company, phone, next_at, next_note FROM contacts
      WHERE next_kind = 'callback' AND next_at <= $1 AND next_at >= $2`, [soon, late]);
  for (const c of callbacks) {
    if (await sendOnce(`cb:${c.id}:${new Date(c.next_at).toISOString()}`, {
      title: `Call back ${who(c)} now`, body: c.next_note || c.company || 'Tap to open',
      url: `/#contact=${c.id}`, tag: `cb-${c.id}`,
    })) sent++;
  }
  const leakSoon = new Date(now.getTime() + 16 * 60 * 1000).toISOString();
  const leaks = await db.q(
    `SELECT id, name, company, phone, leak_at FROM contacts
      WHERE leak_at IS NOT NULL AND leak_done = FALSE AND leak_at <= $1 AND leak_at >= $2`, [leakSoon, late]);
  for (const c of leaks) {
    if (await sendOnce(`leak:${c.id}:${new Date(c.leak_at).toISOString()}`, {
      title: `Leak Check soon: ${who(c)}`,
      body: `Starts at ${new Intl.DateTimeFormat('en-US', { timeZone: USER_TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(c.leak_at))} your time — open for details`,
      url: `/#contact=${c.id}`, tag: `leak-${c.id}`,
    })) sent++;
  }
  return sent;
}

module.exports = { publicKey, subscribe, unsubscribe, count, send, sendOnce, tick };
