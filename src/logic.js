'use strict';

/**
 * The CRM rules, kept in one place so they're easy to read and change:
 *   • stages a contact moves through
 *   • what happens after each call (follow-up dates, tries, stage changes)
 *   • who is on today's call list, and in what order
 *   • the scoreboard numbers
 *   • time-zone helpers (your day vs the prospect's local time)
 */

// ── Stages ───────────────────────────────────────────────────────────────────
const LIVE_STAGES = ['New', 'Trying', 'Talked', 'Leak Check', 'Client'];
const DEAD_STAGES = ['Not interested', 'No response', 'Do not call'];
const STAGES = [...LIVE_STAGES, ...DEAD_STAGES];
const RANK = Object.fromEntries(LIVE_STAGES.map((s, i) => [s, i]));

const OUTCOMES = ['Connected', 'Voicemail', 'Busy', 'No Answer', 'Failed'];
// 'ai' = an AI receptionist answered: no conversation, so it follows the retry rhythm
// 2026-11-17: + 'menu' (phone menu / "press 1"), 'badline' (they couldn't hear me / one-way audio),
// 'hungup' (hung up straight away) → retry rhythm like 'ai'; 'disconnected' → closed like 'wrong'
// 2026-11-27: + 'noanswer' (rang out, nobody picked up, but the line reported connected) → saved as No Answer, retry rhythm
const REACHED = ['owner', 'gatekeeper', 'ai', 'none', 'noanswer', 'wrong', 'menu', 'badline', 'hungup', 'disconnected'];
const RESULTS = ['none', 'callback', 'leak', 'client', 'not_interested', 'nofit'];

// No-conversation retry rhythm: after try N, wait RETRY_DAYS[N-1] days. After the last, stop.
const RETRY_DAYS = [2, 3, 30];
const FOLLOWUP_DAYS = 2; // talked to the owner but nothing booked → follow up in 2 days

// ── Time zones ───────────────────────────────────────────────────────────────
const USER_TZ = process.env.USER_TZ || 'America/New_York';

const ZONE_IANA = {
  eastern: 'America/New_York', central: 'America/Chicago', mountain: 'America/Denver',
  pacific: 'America/Los_Angeles', arizona: 'America/Phoenix', alaska: 'America/Anchorage', hawaii: 'Pacific/Honolulu',
};
const STATE_ZONE = {
  CT: 'Eastern', DE: 'Eastern', DC: 'Eastern', FL: 'Eastern', GA: 'Eastern', IN: 'Eastern', KY: 'Eastern', ME: 'Eastern',
  MD: 'Eastern', MA: 'Eastern', MI: 'Eastern', NH: 'Eastern', NJ: 'Eastern', NY: 'Eastern', NC: 'Eastern', OH: 'Eastern',
  PA: 'Eastern', RI: 'Eastern', SC: 'Eastern', VT: 'Eastern', VA: 'Eastern', WV: 'Eastern',
  AL: 'Central', AR: 'Central', IL: 'Central', IA: 'Central', KS: 'Central', LA: 'Central', MN: 'Central', MS: 'Central',
  MO: 'Central', NE: 'Central', ND: 'Central', OK: 'Central', SD: 'Central', TN: 'Central', TX: 'Central', WI: 'Central',
  CO: 'Mountain', ID: 'Mountain', MT: 'Mountain', NM: 'Mountain', UT: 'Mountain', WY: 'Mountain', AZ: 'Arizona',
  CA: 'Pacific', NV: 'Pacific', OR: 'Pacific', WA: 'Pacific', AK: 'Alaska', HI: 'Hawaii',
};
const ZONE_ORDER = { Eastern: 0, Central: 1, Mountain: 2, Arizona: 2, Pacific: 3, Alaska: 4, Hawaii: 5 };

/** "Central" / "central" / "" + state "TX" → "Central" */
function zoneName(timezone, state) {
  const t = String(timezone || '').trim().toLowerCase();
  for (const k of Object.keys(ZONE_IANA)) if (t.startsWith(k)) return k[0].toUpperCase() + k.slice(1);
  return STATE_ZONE[String(state || '').trim().toUpperCase()] || '';
}

/** minutes to add to UTC to get local time in `tz` at moment `d` */
function tzOffset(d, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - d.getTime()) / 60000);
}

/** "YYYY-MM-DD" of moment `d` in `tz` */
function dayKey(d, tz = USER_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** the UTC moment when local day `key` ("YYYY-MM-DD") starts in `tz` */
function startOfDay(key, tz = USER_TZ) {
  const [y, m, dd] = key.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, dd));
  return new Date(guess.getTime() - tzOffset(guess, tz) * 60000);
}

function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function todayBounds(now = new Date()) {
  const key = dayKey(now);
  return { key, start: startOfDay(key), end: startOfDay(addDays(key, 1)) };
}

// ── Phones ───────────────────────────────────────────────────────────────────
function phoneKey(p) {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

// ── After a call ─────────────────────────────────────────────────────────────
/**
 * Given the contact as it was and what happened on the call, return the contact fields to change.
 * d = { outcome, reached, result, when (ISO, for call-back / Leak Check), at (call time) }
 */
function afterCall(contact, d, now = new Date()) {
  const up = { last_called_at: d.at || now.toISOString() };
  const stage = contact.stage || 'New';
  const owner = d.reached === 'owner';
  const raise = (to) => (RANK[to] !== undefined && (RANK[stage] === undefined || RANK[stage] < RANK[to]) ? to : stage);
  const when = d.when && !isNaN(new Date(d.when)) ? new Date(d.when).toISOString() : null;

  if (d.reached === 'wrong' || d.reached === 'disconnected' || d.result === 'nofit') {
    const note = { wrong: 'Wrong number', disconnected: 'Number disconnected: find another number' }[d.reached] || 'No fit';
    return { ...up, stage: 'Do not call', next_at: null, next_kind: '', next_note: note };
  }
  if (d.result === 'not_interested') return { ...up, stage: 'Not interested', next_at: null, next_kind: '', next_note: '' };
  if (d.result === 'client') return { ...up, stage: 'Client', next_at: null, next_kind: '', next_note: '', tries: 0 };
  if (d.result === 'leak') {
    return { ...up, stage: 'Leak Check', leak_at: when, leak_done: false, next_at: when, next_kind: 'leak', next_note: 'Leak Check', tries: 0 };
  }
  if (d.result === 'callback') {
    return {
      ...up, stage: owner ? raise('Talked') : raise('Trying'), next_at: when || addDaysIso(now, 1),
      next_kind: 'callback', next_note: '', ...(owner ? { tries: 0 } : {}),
    };
  }
  if (owner) {
    return { ...up, stage: raise('Talked'), tries: 0, next_at: startOfDay(addDays(dayKey(now), FOLLOWUP_DAYS)).toISOString(), next_kind: 'followup', next_note: '' };
  }
  // no conversation (no answer / voicemail / busy / gatekeeper or AI receptionist only)
  // returning a call/text from a client or a do-not-call number: the "they called you" reminder is
  // used up by this try, and their stage stays as it was
  if (theyReached(contact) && (stage === 'Client' || stage === 'Do not call')) return { ...up, next_at: null, next_kind: '', next_note: '' };
  if (stage === 'Leak Check' || stage === 'Client') return up; // don't touch a booked/won contact
  const tries = (contact.tries || 0) + 1;
  if (tries > RETRY_DAYS.length) return { ...up, tries, stage: 'No response', next_at: null, next_kind: '', next_note: '' };
  return {
    ...up, tries, stage: raise('Trying'),
    next_at: startOfDay(addDays(dayKey(now), RETRY_DAYS[tries - 1])).toISOString(), next_kind: 'retry', next_note: '',
  };
}

// ── They got in touch first ──────────────────────────────────────────────────
// A missed call or a text sets this reminder (src/inbound.js). It puts the contact on Today
// whatever their stage — a closed prospect ringing back is the warmest lead on the list.
const THEY_NOTES = ['They called you', 'They texted you'];
const theyReached = (c) => c.next_kind === 'callback' && THEY_NOTES.includes(c.next_note);

/** stage/tries to reset when a closed contact calls or texts: they're back in play */
function reopenOnInbound(contact) {
  return contact.stage === 'No response' || contact.stage === 'Not interested' ? { stage: 'Trying', tries: 0 } : {};
}

function addDaysIso(now, n) {
  return new Date(now.getTime() + n * 86400000).toISOString();
}

// ── Today's list ─────────────────────────────────────────────────────────────
function newOrder(a, b) {
  const tier = (c) => ({ A: 0, B: 1, C: 2 }[String(c.tier || '').toUpperCase()] ?? 3);
  return (
    tier(a) - tier(b) ||
    (a.name ? 0 : 1) - (b.name ? 0 : 1) ||
    (ZONE_ORDER[zoneName(a.timezone, a.state)] ?? 9) - (ZONE_ORDER[zoneName(b.timezone, b.state)] ?? 9) ||
    a.id - b.id
  );
}

// ── Who is likely to pick up right now ───────────────────────────────────────
// Receptionists answer 9–5; owners are on their own phones before the office opens and after it
// closes (and Saturday morning). Local hours, as decimals: 7.5 = 7:30.
const OWNER_HOURS = [[6.5, 9], [17, 19.5]];
const SATURDAY_HOURS = [8, 12];

/** { window: 'owner' | 'office' | 'closed' | '', clock: '7:42 AM' } for this contact's own time zone */
function callWindow(contact, now = new Date()) {
  const tz = ZONE_IANA[zoneName(contact.timezone, contact.state).toLowerCase()];
  if (!tz) return { window: '', clock: '' };
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit',
  }).formatToParts(now).map((x) => [x.type, x.value]));
  const h = +p.hour + +p.minute / 60;
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(now);
  const inside = (r) => h >= r[0] && h < r[1];
  let window;
  if (p.weekday === 'Sun') window = 'closed';
  else if (p.weekday === 'Sat') window = inside(SATURDAY_HOURS) ? 'owner' : 'closed';
  else if (OWNER_HOURS.some(inside)) window = 'owner';
  else if (h >= 9 && h < 17) window = 'office';
  else window = 'closed';
  return { window, clock };
}
const WINDOW_RANK = { owner: 0, office: 1, '': 2, closed: 3 };

/** contacts = every contact row; returns { due, fresh, dialedToday } */
function todayList(contacts, dialedToday, target, now = new Date()) {
  const { start, end } = todayBounds(now);
  const calledToday = (c) => c.last_called_at && new Date(c.last_called_at) >= start;
  const due = contacts
    .filter((c) => ((!DEAD_STAGES.includes(c.stage) && c.stage !== 'Client') || theyReached(c)) && c.next_at && new Date(c.next_at) < end)
    .filter((c) => !calledToday(c) || new Date(c.next_at) > new Date(c.last_called_at))
    .sort((a, b) => new Date(a.next_at) - new Date(b.next_at));
  const room = Math.max(0, target - dialedToday - due.length);
  const mark = (c) => { const w = callWindow(c, now); return { ...c, call_window: w.window, local_clock: w.clock }; };
  // best moment to call first (owner hours), then the usual order
  const fresh = contacts.filter((c) => c.stage === 'New' && !c.last_called_at && !c.next_at).map(mark)
    .sort((a, b) => WINDOW_RANK[a.call_window] - WINDOW_RANK[b.call_window] || newOrder(a, b));
  // 2026-11-25: freshAll = every never-called contact (ids, best-window first) for the "Call new contacts" run
  return { due: due.map(mark), fresh: fresh.slice(0, Math.max(room, 0)), freshLeft: fresh.length, freshAll: fresh.map((c) => c.id), dialedToday, target };
}

// ── Scoreboard ───────────────────────────────────────────────────────────────
function stats(calls, contacts, days = 14, now = new Date()) {
  const today = dayKey(now);
  const blank = (key) => ({ day: key, dials: 0, pickups: 0, owner: 0, gatekeeper: 0, ai: 0, leak: 0, minutes: 0 });
  const byDay = {};
  for (let i = days - 1; i >= 0; i--) { const k = addDays(today, -i); byDay[k] = blank(k); }
  const total = { dials: 0, pickups: 0, owner: 0, gatekeeper: 0, ai: 0, leak: 0, minutes: 0 };
  const byNumber = {};
  for (const c of calls) {
    if (c.direction !== 'outbound') continue;
    const k = dayKey(new Date(c.started_at));
    const rows = [total];
    if (byDay[k]) rows.push(byDay[k]);
    for (const r of rows) {
      r.dials++;
      if (c.outcome === 'Connected') r.pickups++;
      if (c.reached === 'owner') r.owner++;
      if (c.reached === 'gatekeeper') r.gatekeeper++;
      if (c.reached === 'ai') r.ai++;
      if (c.result === 'leak') r.leak++;
      r.minutes += (c.duration || 0) / 60;
    }
    if (c.from_number) {
      const n = (byNumber[c.from_number] ||= { number: c.from_number, calls: 0, pickups: 0, last: null });
      n.calls++;
      if (c.outcome === 'Connected') n.pickups++;
      if (!n.last || c.started_at > n.last) n.last = c.started_at;
    }
  }
  const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0]));
  for (const c of contacts) stageCounts[c.stage] = (stageCounts[c.stage] || 0) + 1;
  const week = Object.values(byDay).slice(-7).reduce((a, r) => {
    for (const k of Object.keys(a)) a[k] += r[k];
    return a;
  }, { dials: 0, pickups: 0, owner: 0, gatekeeper: 0, ai: 0, leak: 0, minutes: 0 });
  const round = (r) => ({ ...r, minutes: Math.round(r.minutes) });
  return {
    today: round(byDay[today]),
    week: round(week),
    total: round(total),
    days: Object.values(byDay).map(round),
    numbers: Object.values(byNumber).map((n) => ({ ...n, answerRate: n.calls ? Math.round((n.pickups / n.calls) * 100) : 0 })),
    stages: stageCounts,
    leakChecks: contacts.filter((c) => c.leak_at).length,
    clients: stageCounts.Client || 0,
  };
}

module.exports = {
  STAGES, LIVE_STAGES, DEAD_STAGES, OUTCOMES, REACHED, RESULTS, RETRY_DAYS, USER_TZ,
  zoneName, ZONE_IANA, dayKey, startOfDay, addDays, todayBounds, tzOffset,
  phoneKey, afterCall, todayList, stats, callWindow, theyReached, reopenOnInbound,
};
