/* Softphone CRM — the whole front end (plain JS, no build step).
   Phone-style screens: Today · Contacts · Keypad · Recents · Stats, a contact page with the full
   history, an in-call screen and an "after the call" sheet that sets the next follow-up.
   Calls go through the SignalWire, Twilio or Telnyx browser SDK; everything else is the app's own /api. */
'use strict';

// ── icons ─────────────────────────────────────────────────────────────────────
const P = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const I = {
  phone: P('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  phoneFill: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>',
  today: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/>'),
  users: P('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a6 6 0 0 0-4-5.6"/>'),
  keypad: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="4.5" r="1.9"/><circle cx="12" cy="4.5" r="1.9"/><circle cx="18" cy="4.5" r="1.9"/><circle cx="6" cy="10.5" r="1.9"/><circle cx="12" cy="10.5" r="1.9"/><circle cx="18" cy="10.5" r="1.9"/><circle cx="6" cy="16.5" r="1.9"/><circle cx="12" cy="16.5" r="1.9"/><circle cx="18" cy="16.5" r="1.9"/><circle cx="12" cy="22" r="1.9"/></svg>',
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  chart: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  back: P('<path d="m15 18-6-6 6-6"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  mic: P('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  micOff: P('<path d="m3 3 18 18M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 10.6 6M12 18v3"/>'),
  rec: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="6"/></svg>',
  doc: P('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>'),
  globe: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  linkedin: P('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10.5V17M8 7.5v.01M12 17v-6.5M12 13.5a2.5 2.5 0 0 1 5 0V17"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  bell: P('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  x: P('<path d="M18 6 6 18M6 6l12 12"/>'),
  del: P('<path d="M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="m17 9-6 6M11 9l6 6"/>'),
  out: P('<path d="M7 17 17 7M8 7h9v9"/>'),
  in: P('<path d="M17 7 7 17M16 17H7V8"/>'),
  miss: P('<path d="m3 7 6 6 4-4 8 8"/>'),
  text: P('<path d="M4 5h16v11H9l-5 4z"/>'),
  play: P('<path d="M6 4v16l14-8z"/>'),
  upload: P('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'),
  check: P('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>'),
  star: P('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>'),
};

// ── recording consent ─────────────────────────────────────────────────────────
// US states where EVERY person on the call must agree to be recorded, guessed from the area
// code (only a hint: mobile numbers move), so it errs toward not auto-recording.
const ALL_PARTY = {
  CA: [209, 213, 279, 310, 323, 341, 350, 369, 408, 415, 424, 442, 510, 530, 559, 562, 619, 626, 628, 650, 657, 661, 669, 707, 714, 747, 760, 805, 818, 820, 831, 840, 858, 909, 916, 925, 949, 951],
  CT: [203, 475, 860, 959], DE: [302],
  FL: [239, 305, 321, 324, 352, 386, 407, 448, 561, 645, 656, 689, 727, 728, 754, 772, 786, 813, 850, 863, 904, 941, 954],
  IL: [217, 224, 309, 312, 331, 447, 464, 618, 630, 708, 730, 773, 779, 815, 847, 861, 872],
  MD: [227, 240, 301, 410, 443, 667], MA: [339, 351, 413, 508, 617, 774, 781, 857, 978],
  MI: [231, 248, 269, 313, 517, 586, 616, 679, 734, 810, 906, 947, 989], MT: [406], NV: [702, 725, 775], NH: [603],
  PA: [215, 223, 267, 272, 412, 445, 484, 570, 582, 610, 717, 724, 814, 835, 878], WA: [206, 253, 360, 425, 509, 564],
};
const AREA_STATE = {};
for (const [st, codes] of Object.entries(ALL_PARTY)) for (const c of codes) AREA_STATE[c] = st;
function consentFor(phone) {
  const d = digits10(phone);
  if (d.length !== 10) return { allParty: true, label: 'unknown location' };
  const st = AREA_STATE[Number(d.slice(0, 3))];
  return st ? { allParty: true, label: st } : { allParty: false, label: 'one-party state' };
}

// ── small helpers ─────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits10 = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };
function fmtPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  const t = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  if (t.length === 10) return `(${t.slice(0, 3)}) ${t.slice(3, 6)}-${t.slice(6)}`;
  return p || '';
}
function toE164(raw) {
  let s = String(raw || '').trim();
  const plus = s.startsWith('+');
  const d = s.replace(/\D/g, '');
  if (!d) return '';
  if (plus) return '+' + d;
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d[0] === '1') return '+' + d;
  return '+' + d;
}
const initials = (c) => {
  const n = (c.name || c.company || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return ((n[0] || '?')[0] + (n.length > 1 ? n[n.length - 1][0] : '')).toUpperCase();
};
const AV_COLORS = ['#5b8def', '#3fb37f', '#e2885a', '#a77ce8', '#e0607e', '#3aa8c1', '#c49a2c', '#7b8494'];
const avColor = (c) => AV_COLORS[(Number(c.id) || digits10(c.phone).length) % AV_COLORS.length];
const avatar = (c, cls = '') => `<div class="av ${cls}" style="--av:${avColor(c)}">${esc(initials(c))}</div>`;
const title = (c) => c.name || c.company || fmtPhone(c.phone);
const subtitle = (c) => [c.name ? c.company : '', [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

const ZONES = { Eastern: 'America/New_York', Central: 'America/Chicago', Mountain: 'America/Denver', Arizona: 'America/Phoenix', Pacific: 'America/Los_Angeles', Alaska: 'America/Anchorage', Hawaii: 'Pacific/Honolulu' };
const MY_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const theirTz = (c) => (c && ZONES[c.timezone]) || '';
const fmt = (d, opts, tz) => new Intl.DateTimeFormat('en-US', { ...opts, ...(tz ? { timeZone: tz } : {}) }).format(d);
const timeOf = (d, tz) => fmt(d, { hour: 'numeric', minute: '2-digit' }, tz).toLowerCase().replace(' ', '');
const hourIn = (tz) => Number(fmt(new Date(), { hour: 'numeric', hourCycle: 'h23' }, tz));
const dayStr = (d, tz) => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }, tz);
function whenLabel(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const tom = new Date(now.getTime() + 86400000);
  const yes = new Date(now.getTime() - 86400000);
  let day;
  if (dayStr(d) === dayStr(now)) day = 'Today';
  else if (dayStr(d) === dayStr(tom)) day = 'Tomorrow';
  else if (dayStr(d) === dayStr(yes)) day = 'Yesterday';
  else if (Math.abs(d - now) < 6 * 86400000) day = fmt(d, { weekday: 'short' });
  else day = fmt(d, { day: 'numeric', month: 'short' });
  const midnight = fmt(d, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }) === '00:00';
  return withTime && !midnight ? `${day} ${timeOf(d)}` : day;
}
function dur(s) {
  s = Math.max(0, Math.round(s || 0));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
function clock(s) { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

/** minutes to add to UTC to get local time in tz */
function tzOffset(d, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime()) / 60000);
}
/** "YYYY-MM-DDTHH:MM" as wall-clock time in tz → Date */
function fromLocal(value, tz) {
  if (!value) return null;
  const [dpart, tpart = '00:00'] = value.split('T');
  const [y, m, d] = dpart.split('-').map(Number);
  const [hh, mm] = tpart.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  if (!tz) return new Date(y, m - 1, d, hh, mm);
  return new Date(guess.getTime() - tzOffset(guess, tz) * 60000);
}
/** Date → "YYYY-MM-DDTHH:MM" wall clock in tz (for datetime-local inputs) */
function toLocal(date, tz) {
  if (!date) return '';
  const d = new Date(date);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { ...(tz ? { timeZone: tz } : {}), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const STAGE_TAG = { New: 'blue', Trying: 'amber', Talked: 'purple', 'Meeting': 'green', Client: 'green', 'Not interested': '', 'No response': '', 'Do not call': 'red' };
const DEAD = ['Not interested', 'No response', 'Do not call'];
const stageTag = (s) => `<span class="tag ${STAGE_TAG[s] || ''}">${esc(s)}</span>`;
const KIND = { retry: 'Try again', callback: 'Call back', followup: 'Follow up', leak: 'Meeting' };
const REACHED_TXT = { owner: 'Owner', gatekeeper: 'Gatekeeper', ai: 'AI receptionist', none: 'No one', noanswer: "Didn't pick up", wrong: 'Wrong number',
  menu: 'Phone menu', badline: "Bad line, couldn't hear", hungup: 'Hung up right away', disconnected: 'Number disconnected' };
// answers where nobody actually talked with you (for the History "Talked" filter)
const NO_TALK = ['none', 'noanswer', 'wrong', 'menu', 'badline', 'hungup', 'disconnected', 'ai', null, undefined, ''];

/** the saved LinkedIn profile, else a LinkedIn people search for owner + company */
function linkedinUrl(c) {
  const u = String(c.linkedin || '').trim();
  if (u) return /^https?:/i.test(u) ? u : 'https://' + u;
  const q = [c.name, c.company].filter(Boolean).join(' ');
  return q ? 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(q) : '';
}
const RESULT_TXT = { none: '', callback: 'Call back set', leak: 'Meeting booked', client: 'Became a client', not_interested: 'Not interested', nofit: 'No fit' };

// ── state ─────────────────────────────────────────────────────────────────────
const S = {
  booted: false, authed: false, needsPassword: false,
  cfg: { callerIds: [], dailyTarget: 30, ownerGoal: 30, recordMode: 'one-party', script: '' },
  view: localGet('view') || 'today',
  trade: ['solar', 'coaching'].includes(localGet('trade')) ? localGet('trade') : 'roofing', // the lists never mix
  contacts: [], today: null, calls: [], stats: null,
  filter: 'Active', q: '',
  recFilter: 'all',   // History: all | out (calls you made) | in (calls + texts that came in) | talk (you talked to someone)
  hist: null,         // History tab (2026-11-17): { calls, from (ISO), olderAt, firstAt, total, q, search, capped, loading }
  hq: '',             // History search box
  openId: null, detail: null,
  sheet: null,        // { kind, ... } — one bottom sheet at a time
  phone: 'off',       // off | connecting | ready | error
  call: null,         // the live call
  session: null,      // { queue:[ids], i, paused }
  preview: null,      // pre-call card in a run: { id, left, hold, last, info }
  post: null,         // small bar after an unanswered call outside a run
  kp: '',
  toast: null,
  planOpen: {},       // Today's plan: which time blocks are unfolded (by block key); unset = automatic
};

function localGet(k) { try { return localStorage.getItem('sp.' + k); } catch (_) { return null; } }
function localSet(k, v) { try { localStorage.setItem('sp.' + k, v); } catch (_) {} }
/** adds ?trade= so the server only sends the list you're on */
const tq = (url) => `${url}${url.includes('?') ? '&' : '?'}trade=${S.trade}`;
const TRADE_TXT = { roofing: 'Roofing', solar: 'Solar', coaching: 'Coaches' };
function applyTrade() { document.documentElement.dataset.trade = S.trade; }
applyTrade();

// ── api ───────────────────────────────────────────────────────────────────────
async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/login')) { S.authed = false; render(); }
  if (!res.ok) { const e = new Error(json.error || `Error ${res.status}`); e.status = res.status; e.body = json; throw e; }
  return json;
}

async function loadAll() {
  const [cfg, contacts, today, calls] = await Promise.all([
    api('GET', '/api/config'), api('GET', tq('/api/contacts')), api('GET', tq('/api/today')), api('GET', tq('/api/calls?limit=150')),
  ]);
  S.cfg = cfg; S.contacts = contacts; S.today = today; S.calls = calls;
  if (S.view === 'stats') loadStats();
  if (S.view === 'recents') loadHistory('first');
}
async function refresh() {
  try {
    const want = S.trade;
    await flushOutbox(); // calls kept on this device while the server was unreachable
    const [contacts, today, calls] = await Promise.all([api('GET', tq('/api/contacts')), api('GET', tq('/api/today')), api('GET', tq('/api/calls?limit=150'))]);
    if (want !== S.trade) return; // switched lists while this was loading
    S.contacts = contacts; S.today = today; S.calls = calls;
    if (S.openId) await loadDetail(S.openId, true);
    if (S.view === 'stats') await loadStats(true);
    if (S.view === 'recents' && S.hist && !S.hist.search) await loadHistory('refresh');
    render();
  } catch (e) { console.warn('[refresh]', e); }
}
// ── History: every call ever, 14 days at a time, days start at your midnight ──
const HIST_DAYS = 14;
function midnight(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
/** mode: 'first' (newest 14 days) | 'older' (the 14 days ending on the day of the next older call) | 'refresh' (re-read what's on screen) */
async function loadHistory(mode = 'first') {
  const h = S.hist;
  if (h && h.loading) return;
  const want = S.trade;
  const q = S.hq.trim();
  try {
    if (q) {
      S.hist = { ...(h || {}), loading: true }; render();
      const r = await api('GET', tq(`/api/history?q=${encodeURIComponent(q)}`));
      if (want !== S.trade || q !== S.hq.trim()) return;
      S.hist = { ...r, q, loading: false };
    } else if (mode === 'older' && h && h.olderAt) {
      const to = midnight(new Date(h.olderAt)); to.setDate(to.getDate() + 1);
      const from = new Date(to); from.setDate(from.getDate() - HIST_DAYS);
      S.hist = { ...h, loading: true }; render();
      const r = await api('GET', tq(`/api/history?from=${from.toISOString()}&to=${to.toISOString()}`));
      if (want !== S.trade) return;
      S.hist = { ...r, calls: h.calls.concat(r.calls), from: from.toISOString(), q: '', loading: false };
    } else {
      const to = midnight(new Date()); to.setDate(to.getDate() + 1);
      const from = mode === 'refresh' && h && h.from && !h.q ? new Date(h.from) : (() => { const f = new Date(to); f.setDate(f.getDate() - HIST_DAYS); return f; })();
      if (!h) { S.hist = { calls: [], loading: true }; render(); }
      const r = await api('GET', tq(`/api/history?from=${from.toISOString()}&to=${to.toISOString()}`));
      if (want !== S.trade) return;
      S.hist = { ...r, from: from.toISOString(), q: '', loading: false };
    }
    render();
  } catch (e) { if (S.hist) S.hist.loading = false; toast(e.message, 'error'); }
}
let histTimer = null;
function histSearchSoon() { clearTimeout(histTimer); histTimer = setTimeout(() => loadHistory('first'), 350); }
async function loadStats(quiet) {
  try { S.stats = await api('GET', tq('/api/stats?days=14')); if (!quiet) render(); } catch (e) { toast(e.message, 'error'); }
}
async function loadDetail(id, quiet) {
  try {
    const d = await api('GET', `/api/contacts/${id}`);
    if (S.openId === id) { S.detail = d; if (!quiet) render(); }
  } catch (e) { if (e.status === 404) closeDetail(); else toast(e.message, 'error'); }
}
function patchLocal(contact) {
  if (!contact) return;
  const i = S.contacts.findIndex((c) => c.id === contact.id);
  if (i >= 0) S.contacts[i] = contact; else S.contacts.unshift(contact);
  if (S.detail && S.detail.id === contact.id) S.detail = { ...S.detail, ...contact };
}

// ── toast ─────────────────────────────────────────────────────────────────────
let toastTimer = null;
function toast(msg, type = 'info', ms = 3200) {
  S.toast = { msg, type };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { S.toast = null; renderToast(); }, ms);
  renderToast();
}
function renderToast() {
  let el = $('#toast');
  if (!S.toast) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.className = `toast ${S.toast.type}`;
  el.textContent = S.toast.msg;
}

// ══════════════════════════════════════════════════════════════════════════════
//  PHONE — SignalWire (browser SDK v4), Twilio (Voice JS SDK) or Telnyx (WebRTC SDK)
// ══════════════════════════════════════════════════════════════════════════════
let swMod = null, swClient = null, swCall = null, swLocal = null, swRemote = null, swSubs = [], swCancel = false;
// 2026-11-17: the browser's noise filter (on by default) was making the voice muffled on calls
// (recordings: 1–8% of voice energy above 2 kHz vs ~13% on clear calls). Off unless this phone turns it on.
const noiseFilterOn = () => localGet('noiseFilter') === 'on';
const MIC = () => ({ echoCancellation: true, autoGainControl: true, noiseSuppression: noiseFilterOn() });
function applyMicPrefs(client) {
  try { if (client && client.preferences) client.preferences.inputAudioDeviceConstraints = MIC(); } catch (e) { console.warn('[mic prefs]', e); }
}
let rec = null, wakeLock = null, timerInt = null, connectWatch = null;

async function connectPhone() {
  if (S.phone === 'connecting') return;
  S.phone = 'connecting'; renderTop();
  try {
    const t = await api('GET', '/api/token');
    if (S.cfg.provider === 'twilio') return await connectTwilio(t);
    if (S.cfg.provider === 'telnyx') return await connectTelnyx(t);
    if (!swMod) swMod = await import(S.cfg.sdkUrl);
    const { SignalWire } = swMod;
    if (swClient) { try { (swClient.disconnect || swClient.destroy).call(swClient); } catch (_) {} swClient = null; }
    let first = { token: t.token, expiry_at: t.expiresAt };
    const client = new SignalWire({
      async authenticate() {
        if (first) { const f = first; first = null; return f; }
        const n = await api('GET', '/api/token');
        return { token: n.token, expiry_at: n.expiresAt };
      },
      refresh() { return this.authenticate(); },
    });
    swClient = client;
    applyMicPrefs(client);
    // constructing the client signs in by itself; a second connect() races it
    client.ready$ && client.ready$.subscribe((ok) => {
      if (swClient !== client) return;
      S.phone = ok ? 'ready' : 'connecting'; renderTop();
    });
    watchIncoming(client);
    client.errors$ && client.errors$.subscribe((e) => {
      console.error('[signalwire]', e);
      if (swClient === client && !S.call) { S.phone = 'error'; renderTop(); }
    });
    clearTimeout(connectWatch);
    connectWatch = setTimeout(() => { if (swClient === client && S.phone === 'connecting') { S.phone = 'error'; renderTop(); } }, 25000);
  } catch (e) {
    console.error('[connect]', e);
    S.phone = 'error'; renderTop();
    toast(e.message || 'Phone could not connect', 'error', 6000);
  }
}

// ── Twilio + Telnyx: small adapters so a call looks like a SignalWire call to the rest of the app ─
function feed() {
  let last, has = false; const fns = new Set();
  return {
    subscribe(fn) { fns.add(fn); if (has) fn(last); return { unsubscribe: () => fns.delete(fn) }; },
    emit(v) { last = v; has = true; fns.forEach((f) => { try { f(v); } catch (e) { console.error(e); } }); },
  };
}
function shimCall() {
  return { status$: feed(), localStream$: feed(), remoteStream$: feed(), errors$: feed(), selfAudio: true, ended: false };
}
const sdkLoaded = {};
function loadScript(url) {
  if (sdkLoaded[url]) return sdkLoaded[url];
  sdkLoaded[url] = new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = url; el.onload = resolve;
    el.onerror = () => { delete sdkLoaded[url]; reject(new Error('The calling SDK could not load — check your connection')); };
    document.head.appendChild(el);
  });
  return sdkLoaded[url];
}
function dropClient() {
  if (!swClient) return;
  try { (swClient.disconnect || swClient.destroy).call(swClient); } catch (_) {}
  swClient = null;
}

async function connectTwilio(t) {
  await loadScript(S.cfg.sdkUrl);
  const Device = window.Twilio && window.Twilio.Device;
  if (!Device) throw new Error('Twilio Voice SDK failed to load');
  dropClient();
  const opts = { codecPreferences: ['opus', 'pcmu'], logLevel: 'error', closeProtection: true };
  if (S.cfg.phoneOpts && S.cfg.phoneOpts.edge) opts.edge = S.cfg.phoneOpts.edge;
  const device = new Device(t.token, opts);
  const client = {
    device,
    disconnect() { try { device.destroy(); } catch (_) {} },
    async dial(phone, o) {
      const call = await device.connect({ params: { To: phone, CallerId: (o && o.from) || '' } });
      const A = shimCall();
      A.raw = call;
      A.hangup = () => call.disconnect();
      A.sendDigits = (d) => call.sendDigits(d);
      A.mute = (m) => call.mute(m);
      const done = () => { if (!A.ended) { A.ended = true; A.status$.emit('disconnected'); } };
      call.on('ringing', () => A.status$.emit('ringing'));
      call.on('accept', () => {
        A.localStream$.emit((call.getLocalStream && call.getLocalStream()) || null);
        A.remoteStream$.emit((call.getRemoteStream && call.getRemoteStream()) || null);
        A.status$.emit('connected');
      });
      call.on('disconnect', done); call.on('cancel', done); call.on('reject', done);
      call.on('error', (e) => { A.errors$.emit({ fatal: true, error: e }); if (!A.ended) { A.ended = true; A.status$.emit('failed'); } });
      A.status$.emit('connecting');
      return A;
    },
  };
  swClient = client;
  device.on('error', (e) => { console.error('[twilio]', e); if (swClient === client && !S.call) { S.phone = 'error'; renderTop(); toast((e && e.message) || 'Twilio error', 'error', 6000); } });
  device.on('tokenWillExpire', async () => { try { device.updateToken((await api('GET', '/api/token')).token); } catch (_) {} });
  device.on('incoming', (call) => { try { call.reject(); } catch (_) {} }); // incoming calls are SignalWire-only for now
  S.phone = 'ready'; renderTop(); // outbound calls don't need the device registered
}

async function connectTelnyx(t) {
  await loadScript(S.cfg.sdkUrl);
  const RTC = window.TelnyxWebRTC && window.TelnyxWebRTC.TelnyxRTC;
  if (!RTC) throw new Error('Telnyx WebRTC SDK failed to load');
  dropClient();
  const rtc = new RTC({ login_token: t.token });
  rtc.remoteElement = 'remoteMedia';
  const calls = new Map();
  const client = {
    rtc,
    disconnect() { try { rtc.disconnect(); } catch (_) {} },
    async dial(phone, o) {
      const opts = { destinationNumber: phone, audio: true, video: false };
      if (o && o.from) opts.callerNumber = o.from;
      const call = rtc.newCall(opts);
      const A = shimCall();
      A.raw = call;
      A.hangup = () => call.hangup();
      A.sendDigits = (d) => call.dtmf(d);
      A.mute = (m) => (m ? call.muteAudio() : call.unmuteAudio());
      calls.set(call.id, A);
      A.status$.emit('connecting');
      return A;
    },
  };
  swClient = client;
  rtc.on('telnyx.ready', () => { if (swClient === client && !S.call) { S.phone = 'ready'; renderTop(); } });
  rtc.on('telnyx.error', (e) => {
    console.error('[telnyx]', e);
    if (swClient === client && !S.call) { S.phone = 'error'; renderTop(); toast((e && ((e.error && e.error.message) || e.message)) || 'Telnyx error', 'error', 6000); }
  });
  rtc.on('telnyx.socket.close', () => { if (swClient === client && S.phone === 'ready' && !S.call) { S.phone = 'connecting'; renderTop(); } });
  rtc.on('telnyx.notification', (n) => {
    if (!n || n.type !== 'callUpdate' || !n.call) return;
    const call = n.call, A = calls.get(call.id), st = call.state;
    if (!A) { if (call.direction === 'inbound' && st === 'ringing') { try { call.hangup(); } catch (_) {} } return; }
    if (st === 'trying' || st === 'requesting' || st === 'new') A.status$.emit('connecting');
    else if (st === 'early' || st === 'ringing') A.status$.emit('ringing');
    else if (st === 'active') { A.localStream$.emit(call.localStream || null); A.remoteStream$.emit(call.remoteStream || null); A.status$.emit('connected'); }
    else if (st === 'hangup' || st === 'destroy' || st === 'purge') { calls.delete(call.id); if (!A.ended) { A.ended = true; A.status$.emit('disconnected'); } }
  });
  rtc.connect();
  clearTimeout(connectWatch);
  connectWatch = setTimeout(() => { if (swClient === client && S.phone === 'connecting') { S.phone = 'error'; renderTop(); } }, 25000);
}

function pickFrom(contact) {
  const pool = S.cfg.callerIds || [];
  if (!pool.length) return '';
  return contact && contact.id ? pool[contact.id % pool.length] : pool[Math.floor(Math.random() * pool.length)];
}

async function startCall(phone, contact, info = null) {
  phone = toE164(phone);
  if (S.call) return toast('You are already on a call');
  if (!phone || phone.replace(/\D/g, '').length < 10) return toast('That number looks too short', 'error');
  if (!contact) contact = S.contacts.find((c) => digits10(c.phone) === digits10(phone)) || null;
  if (S.phone !== 'ready') {
    toast(S.phone === 'connecting' ? 'Phone is still connecting — try again in a moment' : 'Phone is offline — tap the dot at the top to reconnect', 'error', 5000);
    if (S.phone !== 'connecting') connectPhone();
    return;
  }
  const tz = theirTz(contact);
  if (tz) {
    const h = hourIn(tz);
    if ((h < 8 || h >= 21) && !confirm(`It's ${timeOf(new Date(), tz)} for them. US rules allow calls only 8am–9pm their time.\n\nCall anyway?`)) return;
  }
  S.call = {
    phone, contact, from: pickFrom(contact), status: 'calling', t0: null, muted: false,
    pad: false, script: false, digits: '', live: false, recording: false, consent: consentFor(phone), startedAt: new Date().toISOString(),
    info, // the contact's history, so the call screen can show "last time…"
  };
  closeSheet(true);
  render();
  // 2026-11-20: no history passed in (called from a list row / keypad) → fetch it so it shows while it rings
  if (!info && contact && contact.id) {
    const mine = S.call;
    api('GET', `/api/contacts/${contact.id}`).then((d) => { if (S.call === mine && !mine.info) { mine.info = d; render(); } }).catch(() => {});
  }
  try { wakeLock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (_) { wakeLock = null; }
  swCancel = false;
  const opts = { audio: true, video: false, receiveAudio: true, receiveVideo: false };
  if (S.call.from) { opts.userVariables = { callerId: S.call.from, from: S.call.from }; opts.from = S.call.from; }
  try {
    const call = await swClient.dial(phone, opts);
    wireCall(call);
    if (swCancel) { try { await call.hangup(); } catch (_) {} }
  } catch (e) {
    console.error('[dial]', e);
    const intl = !/^\+1\d{10}$/.test(phone);
    toast(e && e.name === 'CallCreateError'
      ? (intl ? 'SignalWire blocks calls outside the US & Canada on this account.' : 'SignalWire refused this call — check the number.')
      : ((e && e.message) || `${S.cfg.providerLabel || 'The phone company'} refused this call`), 'error', 7000);
    endCall('failed');
  }
}

/** follow a call's audio and status — the same for calls you make and calls you answer */
function wireCall(call) {
  swCall = call;
  // the client preference covers the mic at dial time; this also covers SDK builds that ignore it
  if (call && typeof call.setNoiseSuppression === 'function') Promise.resolve(call.setNoiseSuppression(noiseFilterOn())).catch((e) => console.warn('[mic]', e));
  const sub = (obs, fn) => { if (obs && obs.subscribe) swSubs.push(obs.subscribe(fn)); };
  sub(call.localStream$, (st) => { swLocal = st || null; if (st && S.call && S.call.muted) st.getAudioTracks().forEach((t) => { t.enabled = false; }); });
  sub(call.remoteStream$, (st) => {
    swRemote = st || null;
    const el = $('#remoteMedia');
    if (call.selfAudio) return; // Twilio / Telnyx play the call audio themselves (attaching it again would echo)
    if (el && st && el.srcObject !== st) { el.srcObject = st; el.muted = false; el.play().catch(() => toast('Tap the screen to hear the call', 'error')); }
  });
  sub(call.status$, (st) => {
    if (!S.call) return;
    if (st === 'ringing' || st === 'connecting') { if (!S.call.live) { S.call.status = S.call.direction === 'inbound' ? 'connecting' : 'ringing'; renderCallStatus(); } }
    else if (st === 'connected') onLive();
    else if (st === 'disconnected' || st === 'failed' || st === 'destroyed') endCall(S.call.live ? 'done' : st === 'failed' ? 'failed' : 'noanswer');
  });
  sub(call.errors$, (ev) => {
    console.error('[call]', ev);
    if (ev && ev.fatal) toast((ev.error && ev.error.message) || 'Call error', 'error', 6000);
  });
}

// ── incoming calls ────────────────────────────────────────────────────────────
// SignalWire rings the app for ~20s (Settings → Incoming calls); not answered → voicemail.
let ringer = null;
function startRingtone() {
  stopRingtone();
  let ctx = null;
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}
  const burst = () => {
    if (navigator.vibrate) navigator.vibrate([400, 200, 400]);
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    [0, 0.45].forEach((at) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.35);
    });
  };
  burst();
  ringer = { ctx, timer: setInterval(burst, 2500) };
}
function stopRingtone() {
  if (!ringer) return;
  clearInterval(ringer.timer);
  try { ringer.ctx && ringer.ctx.close(); } catch (_) {}
  ringer = null;
  if (navigator.vibrate) navigator.vibrate(0);
}

function watchIncoming(client) {
  const obs = client.session && client.session.incomingCalls$;
  if (!obs || !obs.subscribe) { console.warn('[incoming] this SDK build has no incomingCalls$'); return; }
  obs.subscribe((calls) => {
    const ringing = (calls || []).find((c) => c && c.status === 'ringing' && c.direction !== 'outbound');
    if (!ringing) {
      if (S.incoming) { stopRingtone(); S.incoming = null; render(); } // caller hung up / went to voicemail
      return;
    }
    if (S.incoming && S.incoming.raw === ringing) return;
    if (S.call) { try { ringing.reject(); } catch (_) {} return; } // busy → straight to voicemail
    const raw = String(ringing.from || '');
    const phone = toE164(raw.replace(/^(sip:|tel:)/i, '').split('@')[0]);
    const contact = S.contacts.find((c) => digits10(c.phone) && digits10(c.phone) === digits10(phone)) || null;
    S.incoming = { raw: ringing, phone, contact, name: contact ? title(contact) : (ringing.fromName && ringing.fromName !== '_undef_' ? ringing.fromName : fmtPhone(phone)) };
    if (S.preview) S.preview.hold = true; // a calling run waits while you take this
    startRingtone();
    if (document.hidden && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((r) => r.showNotification(`Incoming call: ${S.incoming ? S.incoming.name : ''}`, { body: 'Open the app to answer', tag: 'incoming', icon: '/icons/icon-192.png', requireInteraction: true })).catch(() => {});
    }
    render();
  });
}

async function answerIncoming() {
  const inc = S.incoming; if (!inc) return;
  stopRingtone();
  S.incoming = null;
  S.call = {
    phone: inc.phone, contact: inc.contact, from: '', direction: 'inbound', status: 'connecting', t0: null, muted: false,
    pad: false, script: false, digits: '', live: false, recording: false, consent: consentFor(inc.phone), startedAt: new Date().toISOString(),
  };
  closeSheet(true);
  render();
  try { wakeLock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (_) { wakeLock = null; }
  wireCall(inc.raw);
  try { await inc.raw.answer({ audio: true, video: false }); }
  catch (e) { console.error('[answer]', e); toast('Could not answer — check the microphone permission', 'error', 6000); endCall('failed'); }
}
function declineIncoming() {
  const inc = S.incoming; if (!inc) return;
  stopRingtone();
  S.incoming = null;
  try { inc.raw.reject(); } catch (_) {}
  toast('Declined — they can leave a voicemail');
  render();
}

function onLive() {
  const c = S.call;
  if (!c || c.live) return;
  c.live = true; c.status = 'live'; c.t0 = Date.now();
  if (navigator.vibrate) navigator.vibrate(60);
  render();
  clearInterval(timerInt);
  timerInt = setInterval(renderCallStatus, 1000);
  const mode = S.cfg.recordMode;
  if (mode === 'one-party' && !c.consent.allParty) setTimeout(() => startRecording('one-party'), 700);
}

function hangup() {
  if (!S.call) return;
  if (swCall) { Promise.resolve(swCall.hangup()).catch(() => endCall(S.call && S.call.live ? 'done' : 'noanswer')); }
  else { swCancel = true; endCall('noanswer'); }
}

function toggleMute() {
  const c = S.call; if (!c) return;
  c.muted = !c.muted;
  if (swLocal) swLocal.getAudioTracks().forEach((t) => { t.enabled = !c.muted; });
  if (swCall && typeof swCall.mute === 'function') { try { swCall.mute(c.muted); } catch (e) { console.warn('[mute]', e); } }
  render();
}

function sendDigit(d) {
  const c = S.call; if (!c) return;
  c.digits += d;
  if (swCall && swCall.sendDigits) Promise.resolve(swCall.sendDigits(d)).catch((e) => console.warn('[dtmf]', e));
  render();
}

async function endCall(why) {
  const c = S.call;
  if (!c || c.ending) return;
  c.ending = true;
  clearInterval(timerInt);
  swSubs.forEach((x) => { try { x.unsubscribe(); } catch (_) {} });
  swSubs = []; swCall = null; swLocal = null; swRemote = null;
  const el = $('#remoteMedia'); if (el) el.srcObject = null;
  try { if (wakeLock) await wakeLock.release(); } catch (_) {}
  wakeLock = null;
  const recBlob = (await stopRecording()) || c.pendingRec || null;
  // 2026-11-25: the browser says "connected" while it is still ringing, so ask SignalWire's call log
  // whether anyone really picked up (max ~5 s; if it can't tell, keep what the browser said)
  const endedAt = Date.now();
  S.call = null;
  render();
  let live = c.live;
  if (live && (c.direction || 'outbound') === 'outbound') {
    const check = await Promise.race([
      api('GET', `/api/call-answered?phone=${encodeURIComponent(c.phone)}&since=${encodeURIComponent(c.startedAt)}`).catch(() => null),
      new Promise((r) => setTimeout(() => r(null), 5000)),
    ]);
    if (check && check.answered === false) live = false;
  }
  const duration = live ? Math.round((endedAt - c.t0) / 1000) : 0;
  const outcome = live ? 'Connected' : why === 'failed' ? 'Failed' : 'No Answer';

  const body = {
    contact_id: c.contact ? c.contact.id : null, phone: c.phone, from_number: c.from, direction: c.direction || 'outbound',
    outcome, duration, started_at: c.startedAt,
  };
  let saved = null, unsavedKey = null;
  try {
    saved = await saveCall(body);
    if (saved.contact) patchLocal(saved.contact);
  } catch (e) {
    // 2026-11-16: never drop a call — keep it on this device and send it when the server answers again.
    // A picked-up call waits for "how did it go?" so the answer travels with it.
    unsavedKey = queueCall(body, live);
    toast('The server did not answer — this call is kept on this device and will be saved automatically', 'error', 7000);
  }
  // the recording goes up even when the call row could not be saved yet (it shows on the contact)
  if (recBlob) uploadRecording(recBlob, saved ? saved.call.id : null, saved && saved.contact ? saved.contact.id : (c.contact ? c.contact.id : null), c.phone);

  const after = {
    kind: 'after', callId: saved && saved.call.id, unsavedKey, contact: (saved && saved.contact) || c.contact, phone: c.phone,
    outcome, duration, live, reached: live ? '' : 'none', result: 'none', when: '', whenTz: 'their', notes: c.notes || '',
    fromRun: Boolean(S.session) && c.direction !== 'inbound',
  };
  const missLabel = outcome === 'Failed' ? 'Call failed' : 'No answer';
  if (c.direction === 'inbound' && !live) { refresh(); return; } // answering failed; it's logged as missed
  if (live) openSheet(after);
  else if (S.session) nextInSession({ label: missLabel, callId: after.callId, name: after.contact ? title(after.contact) : fmtPhone(c.phone) });
  else showPost({ label: missLabel, after });
  refresh();
}

// ── calls the server didn't take (it was asleep / no signal): kept here, sent later ─
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** three tries a few seconds apart; a plain "no" from the server (4xx) is not retried */
async function saveCall(body) {
  let err;
  for (const wait of [0, 1500, 4000]) {
    if (wait) await sleep(wait);
    try { return await api('POST', '/api/calls', body); } catch (e) { err = e; if (e.status && e.status < 500) break; }
  }
  throw err;
}
function outbox() { try { return JSON.parse(localGet('outbox') || '[]') || []; } catch (_) { return []; } }
function setOutbox(list) { localSet('outbox', JSON.stringify(list)); }
/** hold = wait for the after-call answer before sending */
function queueCall(body, hold) {
  const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  setOutbox([...outbox(), { key, body, hold: Boolean(hold) }]);
  return key;
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !outbox().length) return;
  flushing = true;
  try {
    for (const item of outbox()) {
      if (item.hold) continue;
      try {
        const r = await api('POST', '/api/calls', item.body);
        if (r.contact) patchLocal(r.contact);
      } catch (e) {
        if (!e.status || e.status >= 500 || e.status === 401) break; // still down / signed out → try again later
        console.warn('[outbox] the server refused a kept call, dropping it', item.body, e.message);
      }
      setOutbox(outbox().filter((x) => x.key !== item.key));
    }
  } finally { flushing = false; }
}

// ── after an unanswered call outside a run: a small bar instead of a whole sheet ─
let postTimer = null;
function showPost(p) {
  clearTimeout(postTimer);
  S.post = p;
  postTimer = setTimeout(() => { S.post = null; render(); }, 12000);
  render();
}
function hidePost() { clearTimeout(postTimer); S.post = null; }

// ── recording ─────────────────────────────────────────────────────────────────
function startRecording(consent) {
  const c = S.call;
  if (!c || rec || typeof MediaRecorder === 'undefined') return;
  if (!swLocal && !swRemote) { toast('Could not reach the call audio to record it', 'error'); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    const merger = ctx.createChannelMerger(2);
    // you on the left channel, them on the right
    if (swLocal && swLocal.getAudioTracks().length) ctx.createMediaStreamSource(swLocal).connect(merger, 0, 0);
    if (swRemote && swRemote.getAudioTracks().length) ctx.createMediaStreamSource(swRemote).connect(merger, 0, 1);
    merger.connect(dest);
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = new MediaRecorder(dest.stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    const chunks = [];
    recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    recorder.start(1000);
    rec = { recorder, chunks, ctx, t0: Date.now(), mime: (recorder.mimeType || mime || 'audio/webm').split(';')[0], consent };
    c.recording = true;
    render();
  } catch (e) { console.error('[rec]', e); toast('Recording failed to start', 'error'); }
}
function stopRecording() {
  const r = rec;
  if (!r) return Promise.resolve(null);
  rec = null;
  if (S.call) S.call.recording = false;
  return new Promise((resolve) => {
    r.recorder.onstop = () => {
      try { r.ctx.close(); } catch (_) {}
      const blob = new Blob(r.chunks, { type: r.mime });
      resolve(blob.size > 1000 ? { blob, mime: r.mime, consent: r.consent, t0: r.t0, duration: Math.round((Date.now() - r.t0) / 1000) } : null);
    };
    try { r.recorder.stop(); } catch (_) { resolve(null); }
  });
}
async function uploadRecording(r, callId, contactId, phone) {
  // 2026-11-16: check the server's answer (a refused upload used to look like success), try three
  // times, and if it still fails put the audio in this device's Downloads so it is never lost
  const meta = JSON.stringify({ call_id: callId, contact_id: contactId, phone, consent: r.consent, started_at: new Date(r.t0).toISOString(), duration: r.duration });
  for (const wait of [0, 2000, 6000]) {
    if (wait) await sleep(wait);
    try {
      const res = await fetch('/api/recordings', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': r.mime, 'X-Rec-Meta': meta }, body: r.blob });
      if (res.ok) { if (S.openId && S.openId === contactId) loadDetail(contactId); return true; }
      if (res.status < 500) break; // refused for good (signed out, too big…) → keep a copy instead
    } catch (_) { /* no connection → next try */ }
  }
  try {
    const ext = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' }[r.mime] || 'webm';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.blob);
    a.download = `call-${digits10(phone) || 'unknown'}-${new Date(r.t0).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('The recording could not be uploaded — a copy was saved to this device\'s Downloads', 'error', 9000);
  } catch (_) { toast('The recording could not be saved', 'error', 7000); }
  return false;
}
function toggleRecord() {
  const c = S.call; if (!c || !c.live) return;
  if (c.recording) { stopRecording().then((r) => { if (r) c.pendingRec = r; }); render(); return; }
  if (c.consent.allParty && !confirm(`${c.consent.label}: everyone on the call must agree to be recorded.\n\nDid they say yes?`)) return;
  startRecording(c.consent.allParty ? 'agreed' : 'manual');
}

// ── dial sessions (call down the list one after another) ─────────────────────
function startSession() {
  const t = S.today;
  if (!t) return;
  // Meetings are appointments, not cold calls — they stay on the list as reminders only
  // 2026-11-20: with a plan for today, go down the plan in time order (skipping anyone already called)
  const planned = planLeft(t);
  const queue = planned.length ? planned.map((it) => it.id)
    : [...t.due.filter((c) => new Date(c.next_at) <= endOfToday() && c.next_kind !== 'leak'), ...t.fresh].map((c) => c.id);
  if (!queue.length) return toast('Nobody left to call today');
  hidePost();
  S.session = { queue, i: 0, done: 0 };
  showPreview(null);
}
// 2026-11-25: "Call new contacts" — go through every never-called contact one by one (no notes to read first).
// Anyone called since the list loaded (or with any past call) is skipped.
function newRunIds() {
  const t = S.today; if (!t) return [];
  return (t.freshAll || t.fresh.map((c) => c.id)).filter((id) => {
    const c = S.contacts.find((x) => x.id === id);
    return c && c.stage === 'New' && !c.last_called_at;
  });
}
function startNewRun() {
  const queue = newRunIds();
  if (!queue.length) return toast('No new contacts left on this list');
  hidePost();
  S.session = { queue, i: 0, done: 0, kind: 'new' };
  showPreview(null);
}
function newRunButton() {
  const n = newRunIds().length;
  return n ? `<button class="btn block" data-a="startNewRun" style="margin-top:8px">${I.phoneFill} Call new contacts · ${n}</button>` : '';
}
function endOfToday() { const d = new Date(); d.setHours(23, 59, 59, 999); return d; }
function sessionContact() {
  const s = S.session; if (!s) return null;
  return S.contacts.find((c) => c.id === s.queue[s.i]) || null;
}

// Before each call in a run: a card with who's next and what you know about them. It dials by
// itself after a few seconds (Settings → "Pre-call card"); touching the card holds it.
let previewTimer = null;
function showPreview(last) {
  const s = S.session; if (!s) return;
  while (s.i < s.queue.length && !sessionContact()) s.i++;
  if (s.i >= s.queue.length) { stopSession(true); return; }
  clearInterval(previewTimer);
  const c = sessionContact();
  // 2026-11-25: never called before → nothing to read, dial straight away.
  // Called before → 15 s to read the card (or the Settings value); Pause holds it as long as needed.
  const fresh = c.stage === 'New' && !c.last_called_at;
  // 2026-11-27: "Pause after this call" was pressed → show the next card but dial nothing until Resume / Call
  if (s.paused) {
    S.preview = { id: c.id, left: 0, hold: true, last, info: null, fresh, paused: true };
    if (!fresh) api('GET', `/api/contacts/${c.id}`).then((d) => { if (S.preview && S.preview.id === d.id) { S.preview.info = d; render(); } }).catch(() => {});
    render();
    return;
  }
  if (fresh) {
    S.preview = { id: c.id, left: 0, hold: false, last, info: null, fresh: true };
    render();
    setTimeout(() => { if (S.preview && S.preview.id === c.id && !S.preview.hold && !S.call) callPreview(); }, 400);
    return;
  }
  const secs = Math.max(15, Number(S.cfg.previewSecs) || 0);
  S.preview = { id: c.id, left: secs, hold: false, last, info: null };
  if (secs > 0) {
    previewTimer = setInterval(() => {
      const p = S.preview;
      if (!p || p.hold) return;
      p.left--;
      if (p.left <= 0) callPreview();
      else { const el = $('#pv-count'); if (el) el.textContent = previewCountText(); }
    }, 1000);
  }
  api('GET', `/api/contacts/${c.id}`).then((d) => { if (S.preview && S.preview.id === d.id) { S.preview.info = d; render(); } }).catch(() => {});
  render();
}
function previewCountText() {
  const p = S.preview;
  if (!p) return '';
  if (p.paused) return 'List paused · tap Resume or Call when ready';
  if (p.fresh) return 'New contact · dialing now';
  return p.hold ? 'Paused · tap Resume or Call when ready' : (p.left > 0 ? `Calling in ${p.left}s · Pause to read the notes` : '');
}
function callPreview() {
  clearInterval(previewTimer);
  const c = sessionContact();
  const p = S.preview;
  S.preview = null;
  if (!c) { render(); return; }
  startCall(c.phone, c, p && p.info);
  // the call didn't start (phone offline, or you said no to a late-hour call) → keep the card up
  if (!S.call && S.session) { S.preview = { ...p, hold: true, left: 0 }; render(); }
}
function nextInSession(last) {
  const s = S.session; if (!s) return;
  s.i++; s.done++;
  showPreview(last);
}
function stopSession(finished) {
  clearInterval(previewTimer);
  S.preview = null;
  const done = S.session ? S.session.done : 0;
  S.session = null;
  if (finished) toast(`List finished — ${done} calls. Nice work.`, 'info', 5000);
  render();
}

// ══════════════════════════════════════════════════════════════════════════════
//  RENDER
// ══════════════════════════════════════════════════════════════════════════════
function render() {
  const root = $('#app');
  if (!S.booted) { root.innerHTML = ''; return; }
  if (!S.authed) { root.innerHTML = loginView(); return; }

  // keep focus + cursor and scroll positions across a redraw
  const act = document.activeElement;
  const focusId = act && act.id && root.contains(act) ? act.id : null;
  const sel = focusId && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null;
  const dScroll = $('.detail') ? $('.detail').scrollTop : 0;
  const sScroll = $('.sheet') ? $('.sheet').scrollTop : 0;

  const wide = S.view === 'stats' || S.view === 'keypad';
  root.innerHTML = `
    <div class="main ${wide ? 'wide' : ''}">${mainView()}</div>
    ${tabsView()}
    ${S.openId ? detailView().replace('<div class="detail">', `<div class="detail${anim.detail ? ' anim' : ''}">`) : (!wide ? '<div class="detail-empty">Pick a contact to see everything about them</div>' : '')}
    ${S.call ? callView() : ''}
    ${S.incoming && !S.call ? incomingView() : ''}
    ${S.sheet ? `<div class="scrim${anim.sheet ? ' anim' : ''}" data-a="scrim"><div class="sheet"><div class="grab"></div>${sheetView()}</div></div>` : ''}
    ${S.preview && !S.call ? previewView() : ''}
    ${S.post && !S.call && !S.sheet ? postView() : ''}
  `;
  anim.sheet = false; anim.detail = false; // slide in once, not on every redraw
  if ($('.detail')) $('.detail').scrollTop = dScroll;
  if ($('.sheet')) $('.sheet').scrollTop = sScroll;
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (_) {} }
  }
  renderToast();
}

function renderTop() {
  const el = $('#phonedot');
  if (el) el.outerHTML = phoneDot();
  else render();
}
function renderCallStatus() {
  const el = $('#cs-st');
  if (el && S.call) el.innerHTML = callStatusText();
}

function phoneDot() {
  const map = { ready: ['ok', ''], connecting: ['wait', 'Connecting…'], error: ['bad', 'Offline — tap'], off: ['', 'Off'] };
  const [cls, txt] = map[S.phone] || map.off;
  return `<button id="phonedot" class="pill ${txt ? '' : 'dotonly'}" data-a="reconnect" title="${txt || 'Phone ready'}"><span class="dot ${cls}"></span>${txt}</button>`;
}

function tradeSwitch() {
  const busy = Boolean(S.session || S.call || S.preview);
  return `<div class="trade" role="group" aria-label="Which list">${Object.entries(TRADE_TXT).map(([k, l]) =>
    `<button class="${S.trade === k ? 'on' : ''}" data-a="setTrade" data-v="${k}" aria-pressed="${S.trade === k}" ${busy && S.trade !== k ? 'disabled title="Finish the call or run first"' : ''}>${l}</button>`).join('')}</div>`;
}
function topBar(h, extra = '', kicker = '') {
  return `<div class="top"><div class="ttl">${kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}<h1>${esc(h)}</h1></div>${extra}${tradeSwitch()}${phoneDot()}<button class="iconbtn" data-a="settings" aria-label="Settings">${I.gear}</button></div>`;
}
const secHead = (label, n) => `<div class="sec-h2"><h2>${esc(label)}</h2>${n !== undefined ? `<span class="cnt">${n}</span>` : ''}</div>`;
const emptyState = (head, sub, icon = I.check) => `<div class="empty2"><span class="ei">${icon}</span><b>${esc(head)}</b><span>${esc(sub)}</span></div>`;
const tierTag = (t) => (t ? `<span class="tag tier-${esc(String(t).toLowerCase())}">Tier ${esc(t)}</span>` : '');
function ring(done, target) {
  const C = 2 * Math.PI * 44;
  const pct = Math.min(1, done / Math.max(1, target));
  return `<div class="ring"><svg viewBox="0 0 104 104" aria-hidden="true">
      <circle cx="52" cy="52" r="44" class="ring-track"/>
      <circle cx="52" cy="52" r="44" class="ring-fill" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct)).toFixed(1)}"/>
    </svg><div class="ring-c"><b>${done}</b><span>of ${target}</span></div></div>`;
}

function tabsView() {
  const due = S.today ? S.today.due.filter((c) => new Date(c.next_at) <= endOfToday()).length : 0;
  const t = (id, label, icon, badge = '') => `<button class="tab ${S.view === id ? 'on' : ''}" data-a="tab" data-v="${id}"><span class="ti">${icon}${badge}</span><span>${label}</span></button>`;
  return `<nav class="tabs"><div class="tabs-in">
    ${t('today', 'Today', I.today, due ? `<span class="badge">${due}</span>` : '')}
    ${t('contacts', 'Contacts', I.users)}
    ${t('keypad', 'Keypad', I.keypad)}
    ${t('recents', 'History', I.clock)}
    ${t('stats', 'Stats', I.chart)}
  </div></nav>`;
}

function mainView() {
  if (S.view === 'contacts') return contactsView();
  if (S.view === 'keypad') return keypadView();
  if (S.view === 'recents') return recentsView();
  if (S.view === 'stats') return statsView();
  return todayView();
}

// ── login ─────────────────────────────────────────────────────────────────────
function loginView() {
  return `<div class="login">
    <img src="/icons/icon-192.png" alt="" width="76" height="76" style="border-radius:20px">
    <h1 style="margin:4px 0 0;font-size:26px">DurCall</h1>
    <p class="muted" style="margin:0 0 10px">Calls and contacts in one place</p>
    <form data-f="login">
      <input class="input" id="pw" type="password" autocomplete="current-password" placeholder="Password" required>
      <button class="btn primary block" type="submit">Sign in</button>
      <p id="loginErr" class="small" style="color:var(--red);text-align:center;min-height:18px;margin:0"></p>
    </form>
  </div>`;
}

// ── today ─────────────────────────────────────────────────────────────────────
// two lines only: who, and either why they're on the list or their company
function contactRow(c, right = '', meta = '') {
  const sub = (c.name ? c.company : [c.city, c.state].filter(Boolean).join(', ')) || fmtPhone(c.phone);
  return `<div class="row" data-a="open" data-id="${c.id}" role="button">
    ${avatar(c)}
    <div class="grow">
      <div class="t1">${esc(title(c))}</div>
      <div class="t2">${meta ? `${meta} ` : ''}${meta ? '' : esc(sub)}</div>
    </div>
    ${right}
    <button class="callbtn" data-a="call" data-id="${c.id}" aria-label="Call">${I.phoneFill}</button>
  </div>`;
}

/** green when the owner is likely on their own phone (before/after office hours), grey when reception is */
function windowTag(c) {
  if (!c.call_window) return '';
  const label = { owner: 'Owner hours', office: 'Reception hours', closed: 'Closed' }[c.call_window];
  return `<span class="tag ${c.call_window === 'owner' ? 'green' : ''}" title="Their local time">${label} · ${esc(c.local_clock)}</span>`;
}

function dueMeta(c) {
  const they = c.next_kind === 'callback' && /^They (called|texted) you$/.test(c.next_note || '');
  const kind = they ? c.next_note : c.next_kind === 'retry' ? `Try ${(c.tries || 0) + 1}` : (KIND[c.next_kind] || 'Follow up');
  const d = new Date(c.next_at);
  const overdue = d < new Date(new Date().setHours(0, 0, 0, 0));
  const when = overdue ? `overdue since ${whenLabel(c.next_at, false)}` : whenLabel(c.next_at);
  const cls = c.next_kind === 'leak' ? 'green' : c.next_kind === 'callback' ? 'purple' : overdue ? 'red' : 'amber';
  return `<span class="tag ${cls}">${esc(kind)}</span> ${esc(when)}`;
}

// ── today's plan (2026-11-20) ────────────────────────────────────────────────
// Pushed to PUT /api/plan by a planning script: everyone gets a time
// slot (your time) inside your calling block, grouped into hour-long blocks.
function planLeft(t) {
  if (!t || !t.plan) return [];
  return t.plan.items.filter((it) => !it.called && S.contacts.some((c) => c.id === it.id));
}
function clock12(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (isNaN(h)) return '';
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
function planView(t) {
  const p = t.plan;
  const done = p.items.filter((it) => it.called).length;
  const nowHM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const blocks = p.blocks.length ? p.blocks : [{ key: '', label: 'Today', what: '' }];
  const kindTag = (k) => `<span class="tag ${k === 'New' ? 'blue' : /^Call-back/.test(k) ? 'purple' : 'amber'}">${esc(k)}</span>`;
  return `${secHead(`Today's plan · ${clock12(p.start)}–${clock12(p.end)}`, `${done}/${p.items.length}`)}
  ${blocks.map((b) => {
    const rows = p.items.filter((it) => !b.key || it.block === b.key);
    if (!rows.length) return '';
    const bDone = rows.filter((it) => it.called).length;
    const live = b.start && b.end && (b.end > b.start ? nowHM >= b.start && nowHM < b.end : nowHM >= b.start || nowHM < b.end);
    const open = S.planOpen[b.key] !== undefined ? S.planOpen[b.key] : (live || (bDone < rows.length && !p.blocks.some((x) => x !== b && x.start <= nowHM && x.end > nowHM)));
    return `<div class="sec"><div class="card">
      <button class="plan-h ${live ? 'live' : ''}" data-a="togglePlanBlock" data-k="${esc(b.key)}">
        <div class="grow"><div class="t1">${esc(b.label)}${live ? ' <span class="tag green">Now</span>' : ''}</div>
        <div class="t2">${esc(b.what || '')}</div></div>
        <span class="cnt">${bDone}/${rows.length}</span>
      </button>
      ${open ? rows.map((it) => {
        const c = S.contacts.find((x) => x.id === it.id);
        if (!c) return '';
        const kind = it.why && /^Call-back/.test(it.why) ? 'Call-back' : (c.stage === 'New' && !c.last_called_at ? 'New' : (c.next_kind === 'retry' ? `Try ${(c.tries || 0) + 1}` : (KIND[c.next_kind] || 'Follow up')));
        return `<div class="${it.called ? 'plan-done' : ''}">${contactRow(c, '', `<span class="plan-at">${esc(clock12(it.at))}</span> ${it.called ? '<span class="tag green">Called ✓</span>' : kindTag(kind)} ${esc(it.why || '')}`)}</div>`;
      }).join('') : ''}
    </div></div>`;
  }).join('')}`;
}

function todayView() {
  const t = S.today;
  if (!t) return topBar('Today') + '<div class="empty">Loading…</div>';
  if (t.plan) return todayPlanView(t);
  const dueNow = t.due.filter((c) => new Date(c.next_at) <= endOfToday());
  const left = dueNow.length + t.fresh.length;
  const s = S.session;
  const hit = t.dialedToday >= t.target;
  const showAll = S.allNew;
  return `${topBar('Today')}
  <div class="sec"><div class="card hero3">
    <div class="hero-top">
      ${ring(t.dialedToday, t.target)}
      <div class="h-title">${hit ? 'Target hit 🎉' : `${t.dialedToday} of ${t.target} calls`}</div>
    </div>
    ${s
      ? `<div class="grid2"><button class="btn" data-a="stopSession">Stop</button><button class="btn" data-a="skipSession">Skip</button></div>`
      : `<button class="btn go block big" data-a="startSession" ${left ? '' : 'disabled'}>${I.phoneFill} Call today</button>`}
  </div></div>
  ${t.freshLeft < 5 ? `<p class="lowstock">Only ${t.freshLeft} new prospect${t.freshLeft === 1 ? '' : 's'} left · <a href="#" data-a="addMenu">Add more</a></p>` : ''}
  ${secHead('Follow-ups due', dueNow.length)}
  <div class="sec"><div class="card">${dueNow.length ? dueNow.map((c) => contactRow(c, '', dueMeta(c) + ' ' + windowTag(c))).join('') : emptyState('All caught up', 'No follow-ups due today')}</div></div>
  ${secHead('New prospects', t.fresh.length)}
  <div class="sec"><div class="card">${t.fresh.length
    ? t.fresh.slice(0, showAll ? 999 : 5).map((c) => contactRow(c, '', `${windowTag(c)} ${esc((c.name ? c.company : [c.city, c.state].filter(Boolean).join(', ')) || fmtPhone(c.phone))}`)).join('') +
      (t.fresh.length > 5 ? `<button class="morebtn" data-a="toggleAllNew">${showAll ? 'Show less' : `Show all ${t.fresh.length}`}</button>` : '')
    : emptyState('Target covered', 'Follow-ups fill the rest of today', I.star)}</div></div>`;
}

/** Today when there's a plan: progress, Start calling (down the plan), the blocks, then anything due that the plan doesn't have */
function todayPlanView(t) {
  const s = S.session;
  const left = planLeft(t).length;
  const target = t.plan.items.length || t.target;
  const inPlan = new Set(t.plan.items.map((it) => it.id));
  const extra = t.due.filter((c) => new Date(c.next_at) <= endOfToday() && !inPlan.has(c.id));
  return `${topBar('Today')}
  <div class="sec"><div class="card hero3">
    <div class="hero-top">
      ${ring(t.dialedToday, target)}
      <div class="h-title">${t.dialedToday >= target ? 'Plan done 🎉' : `${t.dialedToday} of ${target} calls`}</div>
    </div>
    ${s
      ? `<div class="grid2"><button class="btn" data-a="stopSession">Stop</button><button class="btn" data-a="skipSession">Skip</button></div>`
      : `<button class="btn go block big" data-a="startSession" ${left ? '' : 'disabled'}>${I.phoneFill} ${left < target ? `Call today · ${left} left` : 'Call today'}</button>`}
  </div></div>
  ${extra.length ? `${secHead('Came up since the plan', extra.length)}
  <div class="sec"><div class="card">${extra.map((c) => contactRow(c, '', dueMeta(c) + ' ' + windowTag(c))).join('')}</div></div>` : ''}
  ${planView(t)}`;
}

// ── contacts ──────────────────────────────────────────────────────────────────
const FILTERS =['Active', 'New', 'Trying', 'Talked', 'Meeting', 'Client', 'Closed', 'All'];
function inFilter(c, f) {
  if (f === 'All') return true;
  if (f === 'Active') return !DEAD.includes(c.stage);
  if (f === 'Closed') return DEAD.includes(c.stage);
  return c.stage === f;
}
function contactsView() {
  const q = S.q.trim().toLowerCase();
  const qd = q.replace(/\D/g, '');
  const match = (c) => !q || [c.name, c.company, c.city, c.state, c.title, c.notes].some((v) => String(v || '').toLowerCase().includes(q)) || (qd.length >= 3 && digits10(c.phone).includes(qd));
  const list = S.contacts.filter((c) => inFilter(c, S.filter) && match(c)).sort((a, b) => title(a).localeCompare(title(b)));
  const count = (f) => S.contacts.filter((c) => inFilter(c, f)).length;
  return `${topBar('Contacts', `<button class="iconbtn" data-a="addMenu" aria-label="Add">${I.plus}</button>`)}
  <div class="search">${I.search}<input id="q" type="search" placeholder="Search name, company, city, number" value="${esc(S.q)}" data-m="q" autocomplete="off"></div>
  <div class="chips">${FILTERS.map((f) => `<button class="chip ${S.filter === f ? 'on' : ''}" data-a="filter" data-v="${f}">${f}<span class="n">${count(f)}</span></button>`).join('')}</div>
  <div class="sec" style="margin-top:8px"><div class="card">
    ${list.length ? list.slice(0, 400).map((c) => contactRow(c, c.stage === 'New' ? '' : stageTag(c.stage))).join('') : `<div class="empty">${S.contacts.length ? 'Nobody matches' : 'No contacts yet. Tap ＋ to add or import.'}</div>`}
  </div>${list.length > 400 ? `<p class="small muted" style="text-align:center">Showing 400 of ${list.length} — search to narrow down</p>` : ''}</div>`;
}

// ── keypad ────────────────────────────────────────────────────────────────────
const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '+'], ['#', '']];
function keypadView() {
  const d = digits10(S.kp);
  const who = d.length >= 7 ? S.contacts.find((c) => digits10(c.phone).endsWith(d) || digits10(c.phone) === d) : null;
  return `${topBar('Keypad')}
  <div class="keypad">
    <input id="kp" class="kp-num" inputmode="tel" value="${esc(S.kp)}" data-m="kp" placeholder=" " autocomplete="off">
    <div class="kp-who">${who ? `${esc(title(who))}${who.company && who.name ? ' · ' + esc(who.company) : ''}` : (S.kp && d.length >= 10 ? '<a data-a="addFromKeypad">Add to contacts</a>' : '')}</div>
    <div class="keys">${KEYS.map(([k, s]) => `<button class="key" data-a="kp" data-k="${k}"><b>${k}</b><small>${s}</small></button>`).join('')}</div>
    <div class="kp-bottom"><span></span>
      <button class="bigcall" data-a="kpCall" ${S.kp ? '' : 'disabled'} aria-label="Call">${I.phoneFill}</button>
      <button class="iconbtn" data-a="kpDel" aria-label="Delete" style="color:var(--ink3);width:56px;height:56px">${I.del}</button>
    </div>
  </div>`;
}

// ── recents ───────────────────────────────────────────────────────────────────
function callLine(cl) {
  if (cl.outcome === 'Text') return 'Text' + (cl.notes ? ` · “${cl.notes}”` : '');
  const parts = [cl.outcome === 'Connected' ? dur(cl.duration) : cl.outcome];
  if (cl.reached && cl.reached !== 'none' && REACHED_TXT[cl.reached]) parts.push(REACHED_TXT[cl.reached]);
  if (RESULT_TXT[cl.result]) parts.push(RESULT_TXT[cl.result]);
  return parts.join(' · ');
}
const REC_FILTERS = [['all', 'All'], ['out', 'Made'], ['in', 'Incoming'], ['talk', 'Talked']];
// 2026-11-17: Recents → History. Every call ever, grouped by day with that day's totals,
// "Load older" goes back as far as you've called, the search box looks through all of it.
const isInbound = (cl) => cl.direction === 'inbound';
const HIST_PICK = { all: () => true, out: (cl) => !isInbound(cl), in: isInbound, talk: (cl) => cl.outcome === 'Connected' && !NO_TALK.includes(cl.reached) };
function histDayLabel(d) {
  const now = new Date();
  const yes = new Date(); yes.setDate(yes.getDate() - 1);
  if (dayStr(d) === dayStr(now)) return 'Today';
  if (dayStr(d) === dayStr(yes)) return 'Yesterday';
  return fmt(d, { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
function recentsView() {
  const h = S.hist;
  const search = `<div class="search" style="margin:4px 16px 10px">${I.search}<input id="hq" type="search" placeholder="Search every call: name, company, number, notes" value="${esc(S.hq)}" data-m="hq" autocomplete="off"></div>`;
  const chips = `<div class="chips">${REC_FILTERS.map(([v, t]) => `<button class="chip ${S.recFilter === v ? 'on' : ''}" data-a="recFilter" data-v="${v}">${t}</button>`).join('')}</div>`;
  if (!h || (h.loading && !h.calls.length)) return `${topBar('History')}${search}${chips}<div class="empty">Loading…</div>`;
  const rows = h.calls.filter(HIST_PICK[S.recFilter] || HIST_PICK.all);
  const since = h.firstAt ? `Since ${fmt(new Date(h.firstAt), { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  const head = `<p class="lowstock" style="margin-top:2px">${h.total || 0} calls in all${since ? ` · ${esc(since)}` : ''}</p>`;
  if (h.search) {
    return `${topBar('History')}${search}${chips}${head}
    ${secHead(`Matches for “${h.q}”`, rows.length)}
    <div class="sec"><div class="card">${rows.length ? rows.map((cl) => callRow(cl, whenLabel(cl.started_at))).join('') : '<div class="empty">No calls match</div>'}</div></div>
    ${h.capped ? '<p class="small muted" style="text-align:center">Showing the newest 300 — search more exactly to narrow down</p>' : ''}`;
  }
  // group by your own calendar day, newest first
  const days = [];
  for (const cl of rows) {
    const d = new Date(cl.started_at);
    const k = dayStr(d);
    if (!days.length || days[days.length - 1].k !== k) days.push({ k, d, calls: [] });
    days[days.length - 1].calls.push(cl);
  }
  const dayHtml = days.map(({ d, calls }) => {
    const made = calls.filter((cl) => !isInbound(cl) && cl.outcome !== 'Text').length;
    const talked = calls.filter(HIST_PICK.talk).length;
    const owner = calls.filter((cl) => cl.reached === 'owner').length;
    const sum = [`${made} made`, talked ? `${talked} talked` : '', owner ? `${owner} owner` : ''].filter(Boolean).join(' · ');
    return `<div class="sec-h2"><h2>${esc(histDayLabel(d))}</h2><span class="cnt">${esc(sum)}</span></div>
      <div class="sec"><div class="card">${calls.map((cl) => callRow(cl, timeOf(new Date(cl.started_at)))).join('')}</div></div>`;
  }).join('');
  const shownFrom = h.from ? fmt(new Date(h.from), { day: 'numeric', month: 'short' }) : '';
  const more = h.olderAt
    ? `<div style="text-align:center;margin:14px 16px 24px"><button class="btn" data-a="histOlder" ${h.loading ? 'disabled' : ''}>${h.loading ? 'Loading…' : 'Load older calls'}</button>
       <div class="small muted" style="margin-top:6px">Showing back to ${esc(shownFrom)} · next older call: ${esc(fmt(new Date(h.olderAt), { day: 'numeric', month: 'short' }))}</div></div>`
    : `<p class="small muted" style="text-align:center;margin:14px 16px 24px">${h.calls.length ? "That's every call — nothing older" : ''}</p>`;
  return `${topBar('History')}${search}${chips}${head}
  ${days.length ? dayHtml : `<div class="sec"><div class="card"><div class="empty">${S.recFilter === 'in' ? 'Nothing came in during these days' : 'No calls in these days'}</div></div></div>`}
  ${more}`;
}
function callRow(cl, when) {
  const isIn = isInbound;
  {
    const c = cl.contact_id ? (S.contacts.find((x) => x.id === cl.contact_id) || { id: cl.contact_id, name: cl.contact_name, company: cl.contact_company, phone: cl.phone }) : { phone: cl.phone };
    const missed = cl.outcome !== 'Connected';
    // incoming calls + texts get an amber tint so they stand out from the calls you made
    const inc = isIn(cl);
    const bg = inc ? 'var(--amber-wash)' : missed ? 'var(--card2)' : 'var(--green-wash)';
    const fg = inc ? 'var(--amber)' : missed ? 'var(--ink3)' : 'var(--green)';
    return `<div class="row" ${inc ? 'style="box-shadow:inset 3px 0 var(--amber)"' : ''} ${c.id ? `data-a="open" data-id="${c.id}"` : `data-a="dialNumber" data-phone="${esc(cl.phone)}"`} role="button">
      <div class="callbtn" style="background:${bg};color:${fg};width:34px;height:34px">${cl.outcome === 'Text' ? I.text : inc ? I.in : missed ? I.miss : I.out}</div>
      <div class="grow">
        <div class="t1" ${missed ? '' : ''}>${esc(c.id ? title(c) : fmtPhone(cl.phone))}</div>
        <div class="t2">${esc(callLine(cl))}${cl.recording_id ? ' · 🎙' : ''}</div>
      </div>
      <div class="end">${esc(when)}</div>
    </div>`;
  }
}

// ── stats ─────────────────────────────────────────────────────────────────────
function statsView() {
  const s = S.stats;
  if (!s) return topBar('Stats') + '<div class="empty">Loading…</div>';
  const pct = Math.min(100, Math.round((s.total.owner / Math.max(1, s.ownerGoal)) * 100));
  const max = Math.max(1, ...s.days.map((d) => d.dials));
  const rate = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const tile = (n, l, sub = '') => `<div class="tile"><div class="n">${n}</div><div class="l">${l}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
  const st = s.stages;
  const flagged = s.numbers.filter((n) => n.calls >= 20 && n.answerRate < 15);
  return `${topBar('Stats')}
  <div class="sec"><div class="card hero">
    <div class="h-title">${s.total.owner} of ${s.ownerGoal} owner talks</div>
    <div class="bar"><i style="width:${pct}%"></i></div>
  </div></div>
  ${flagged.length ? `<p class="lowstock" style="color:var(--red)">${flagged.map((n) => esc(fmtPhone(n.number))).join(', ')} may be marked as spam — rest it</p>` : ''}
  ${secHead('Today')}
  <div class="sec"><div class="tiles">
    ${tile(s.today.dials, 'Calls')}
    ${tile(s.today.pickups, 'Picked up')}
    ${tile(s.today.owner, 'Owner talks')}
    ${tile(s.today.leak, 'Meetings')}
  </div></div>
  <div class="sec" style="margin-top:16px"><details class="card more" ${S.moreStats ? 'open' : ''} data-a-toggle="moreStats">
    <summary>More stats</summary>
    <div class="lbl" style="margin:14px 16px 8px">Last 7 days</div>
    <div class="kv"><div class="v">Calls</div><b>${s.week.dials}</b></div>
    <div class="kv"><div class="v">Picked up</div><b>${s.week.pickups} <span class="small muted">${rate(s.week.pickups, s.week.dials)}</span></b></div>
    <div class="kv"><div class="v">Owner talks</div><b>${s.week.owner}</b></div>
    <div class="kv"><div class="v">Meetings booked</div><b>${s.week.leak}</b></div>
    <div class="lbl" style="margin:18px 16px 0">Calls per day</div>
    <div class="chart">${s.days.map((d) => `<div class="c" title="${d.day}: ${d.dials} calls, ${d.owner} owner talks"><i style="height:${(d.dials / max) * 100}%"><b style="height:${d.dials ? (d.owner / d.dials) * 100 : 0}%"></b></i></div>`).join('')}</div>
    <div class="legend" style="padding-top:8px"><span><i style="background:var(--accent-wash)"></i>Calls</span><span><i style="background:var(--green)"></i>Owner talks</span></div>
    <div class="lbl" style="margin:14px 16px 8px">Pipeline</div>
    ${['New', 'Trying', 'Talked', 'Meeting', 'Client', 'Not interested', 'No response', 'Do not call'].map((k) => `<div class="kv" data-a="pipeline" data-v="${k}" role="button"><div class="v">${k}</div><b>${st[k] || 0}</b></div>`).join('')}
    <div class="lbl" style="margin:14px 16px 8px">Your numbers · picked up</div>
    ${s.numbers.length ? s.numbers.map((n) => `<div class="kv"><div class="v">${esc(fmtPhone(n.number))} <span class="small muted">${n.calls} calls</span></div><b>${n.answerRate}%</b></div>`).join('') : '<div class="kv muted">No calls yet</div>'}
  </details></div>`;
}

// ── contact page ──────────────────────────────────────────────────────────────
function detailView() {
  const c = S.detail && S.detail.id === S.openId ? S.detail : S.contacts.find((x) => x.id === S.openId);
  if (!c) return '<div class="detail"><div class="empty">Loading…</div></div>';
  const tz = theirTz(c);
  const h = tz ? hourIn(tz) : null;
  const okHour = h === null || (h >= 8 && h < 21);
  const others = String(c.other_phones || '').split(/[,;]\s*/).filter(Boolean);
  const site = c.website ? (/^https?:/i.test(c.website) ? c.website : 'https://' + c.website) : '';
  const isDead = DEAD.includes(c.stage);
  const calls = (S.detail && S.detail.calls) || [];
  const recs = (S.detail && S.detail.recordings) || [];
  const recByCall = Object.fromEntries(recs.filter((r) => r.call_id).map((r) => [r.call_id, r]));
  const nextLine = c.next_at && !isDead
    ? `<div class="nexts"><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(c.next_kind === 'retry' ? `Try ${(c.tries || 0) + 1}` : (KIND[c.next_kind] || 'Follow up'))} · ${esc(whenLabel(c.next_at))}</div>
        <div class="small muted">${tz && (c.next_kind === 'callback' || c.next_kind === 'leak') ? `${esc(fmt(new Date(c.next_at), { weekday: 'short', hour: 'numeric', minute: '2-digit' }, tz))} their time` : (c.next_kind === 'retry' ? 'any time that day' : '')}${c.next_note ? ` · ${esc(c.next_note)}` : ''}</div></div>
        <button class="btn sm" data-a="setNext">Change</button><button class="iconbtn" style="color:var(--ink3)" data-a="clearNext" aria-label="Clear follow-up">${I.x}</button></div>`
    : `<div class="nexts"><div style="flex:1" class="muted">${isDead ? 'Closed — nothing planned' : 'Nothing planned yet'}</div><button class="btn sm primary" data-a="setNext">Set follow-up</button></div>`;
  const leak = c.leak_at || c.stage === 'Meeting' || c.stage === 'Client';
  return `<div class="detail">
    <div class="top" style="background:var(--bg)"><button class="iconbtn back" data-a="closeDetail" aria-label="Back">${I.back}</button><span style="flex:1"></span>
      <button class="btn ghost sm" data-a="edit">Edit</button></div>
    <div class="dhead2">
      ${avatar(c, 'md')}
      <div class="dh-text">
        <h2>${esc(title(c))}</h2>
        <div class="sub">${esc([c.name ? c.title : '', c.name ? c.company : ''].filter(Boolean).join(', '))}</div>
        <div class="small muted">${esc([c.city, c.state].filter(Boolean).join(', '))}${tz ? ` · <span style="color:${okHour ? 'var(--green)' : 'var(--red)'}">${timeOf(new Date(), tz)} there${okHour ? '' : ' (too late/early)'}</span>` : ''}</div>
        <button class="stagepill st-${(STAGE_TAG[c.stage] || 'grey')}" data-a="stagePicker">${esc(c.stage)} <span aria-hidden="true">▾</span></button>
      </div>
    </div>
    <div class="actions">
      <button class="act call" data-a="call" data-id="${c.id}">${I.phoneFill}<span>Call</span></button>
      <button class="act" data-a="setNext">${I.bell}<span>Follow-up</span></button>
      <button class="act" data-a="logManual">${I.edit}<span>Log call</span></button>
      ${site ? `<a class="act" href="${esc(site)}" target="_blank" rel="noopener">${I.globe}<span>Website</span></a>` : `<button class="act" disabled>${I.globe}<span>Website</span></button>`}
      ${linkedinUrl(c) ? `<a class="act" href="${esc(linkedinUrl(c))}" target="_blank" rel="noopener">${I.linkedin}<span>${c.linkedin ? 'LinkedIn' : 'Find'}</span></a>` : ''}
    </div>

    <div class="sec"><div class="lbl" style="margin-top:14px">Next step</div><div class="card">
      <div class="pad">${nextLine}</div>
      ${leak ? `
      <div class="kv"><div class="k">Meeting</div><div class="v">${c.leak_at ? esc(whenLabel(c.leak_at)) + (tz ? ` <span class="small muted">(${esc(fmt(new Date(c.leak_at), { weekday: 'short', hour: 'numeric', minute: '2-digit' }, tz))} theirs)</span>` : '') : '<span class="muted">not set</span>'}</div>
        <button class="chip sm ${c.leak_done ? 'on' : ''}" data-a="toggle" data-f="leak_done">${c.leak_done ? '✓ Done' : 'Done?'}</button><button class="btn sm ghost" data-a="setLeak">Edit</button></div>
      <div class="kv"><div class="k">15-min call</div><div class="v">${c.review_at ? esc(whenLabel(c.review_at)) : '<span class="muted">not set</span>'}</div>
        <button class="chip sm ${c.review_held ? 'on' : ''}" data-a="toggle" data-f="review_held">${c.review_held ? '✓ Held' : 'Held?'}</button><button class="btn sm ghost" data-a="setReview">${c.review_at ? 'Edit' : 'Set'}</button></div>` : ''}
    </div></div>

    <div class="sec"><div class="lbl" style="margin-top:14px">Notes</div>
      <textarea id="notes" class="input" placeholder="Anything worth remembering — gatekeeper's name, best time, what they said…" data-save="notes">${esc(c.notes)}</textarea>
    </div>

    <div class="sec"><div class="lbl" style="margin-top:14px">History · ${calls.length} call${calls.length === 1 ? '' : 's'}</div><div class="card">
      ${calls.length ? calls.slice(0, S.allHist ? 999 : 3).map((cl) => {
        const r = recByCall[cl.id];
        const good = cl.outcome === 'Connected';
        const isText = cl.outcome === 'Text';
        return `<div class="hist"><div class="ic ${good ? 'green' : ''}" ${cl.direction === 'inbound' ? 'style="background:var(--amber-wash);color:var(--amber)"' : ''}>${isText ? I.text : cl.direction === 'inbound' ? I.in : good ? I.out : I.miss}</div>
          <div style="flex:1;min-width:0">
            <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:15px">${esc(callLine(cl))}</b><span class="small muted" style="flex:none">${esc(whenLabel(cl.started_at))}</span></div>
            ${cl.notes ? `<div class="small" style="color:var(--ink2);margin-top:2px;white-space:pre-wrap">${esc(cl.notes)}</div>` : ''}
            ${good ? `<button class="btn ghost sm" style="padding:0;height:28px" data-a="editCall" data-id="${cl.id}">Edit what happened</button>` : ''}
            ${r ? `<audio controls preload="none" src="/api/recordings/${r.id}/audio"></audio>` : ''}
          </div></div>`;
      }).join('') + (calls.length > 3 ? `<button class="morebtn" data-a="toggleAllHist">${S.allHist ? 'Show less' : `Show all ${calls.length} calls`}</button>` : '') : '<div class="empty">Not called yet</div>'}
      ${recs.filter((r) => !r.call_id).map((r) => `<div class="hist"><div class="ic">${I.rec}</div><div style="flex:1"><div class="small muted">Recording · ${esc(whenLabel(r.started_at))}</div><audio controls preload="none" src="/api/recordings/${r.id}/audio"></audio></div></div>`).join('')}
    </div></div>

    <div class="sec"><details class="card more" ${S.moreOpen ? 'open' : ''} data-a-toggle="more">
      <summary>Phone numbers & details</summary>
      <div class="kv" data-a="call" data-id="${c.id}" role="button"><div class="k">Phone</div><div class="v" style="color:var(--accent)">${esc(fmtPhone(c.phone))}</div></div>
      ${others.map((p) => `<div class="kv" data-a="dialNumber" data-phone="${esc(p)}" data-cid="${c.id}" role="button"><div class="k">Other phone</div><div class="v" style="color:var(--accent)">${esc(fmtPhone(p))}</div></div>`).join('')}
      ${c.email ? `<div class="kv"><div class="k">Email</div><div class="v"><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></div></div>` : ''}
      ${c.website ? `<div class="kv"><div class="k">Website</div><div class="v"><a href="${esc(site)}" target="_blank" rel="noopener">${esc(c.website)}</a></div></div>` : ''}
      ${c.linkedin ? `<div class="kv"><div class="k">LinkedIn</div><div class="v"><a href="${esc(linkedinUrl(c))}" target="_blank" rel="noopener">${esc(c.linkedin.replace(/^https?:\/\/(www\.)?/i, ''))}</a></div></div>` : ''}
      ${c.timezone ? `<div class="kv"><div class="k">Time zone</div><div class="v">${esc(c.timezone)}</div></div>` : ''}
      ${c.tier ? `<div class="kv"><div class="k">Tier</div><div class="v">${esc(c.tier)}</div></div>` : ''}
      ${signalChips(c) ? `<div class="kv"><div class="k">Signals</div><div class="v pc-chips">${signalChips(c)}</div></div>` : ''}
      <div class="kv"><div class="k">Added</div><div class="v small muted">${esc(whenLabel(c.created_at, false))} · from ${esc(c.source)}</div></div>
    </details></div>
  </div>`;
}

// ── in-call screen ────────────────────────────────────────────────────────────
function callStatusText() {
  const c = S.call;
  if (!c) return '';
  if (c.live) return `${c.recording ? '<span class="recdot"></span>' : ''}${clock((Date.now() - c.t0) / 1000)}`;
  return c.status === 'ringing' ? 'Ringing…' : c.status === 'connecting' ? 'Connecting…' : 'Calling…';
}

function incomingView() {
  const inc = S.incoming;
  const who = inc.contact || { name: inc.name, id: 0 };
  return `<div class="callscreen ringing">
    ${avatar(who, 'lg')}
    <div class="who">${esc(inc.name)}</div>
    <div class="co">${esc(inc.contact ? (subtitle(inc.contact) || fmtPhone(inc.phone)) : fmtPhone(inc.phone))}</div>
    <div class="st">Incoming call…</div>
    ${inc.contact ? callContext(inc.contact, null) : ''}
    <div class="ring-actions">
      <button class="cbtn" data-a="declineIncoming"><i class="decline">${I.phoneFill}</i>Decline</button>
      <button class="cbtn" data-a="answerIncoming"><i class="answer">${I.phoneFill}</i>Answer</button>
    </div>
  </div>`;
}
function callView() {
  const c = S.call;
  const who = c.contact || { phone: c.phone };
  const s = S.session;
  return `<div class="callscreen">
    ${avatar(who.id ? who : { name: '#', id: 0 }, 'lg')}
    <div class="who">${esc(who.id ? title(who) : fmtPhone(c.phone))}</div>
    <div class="co">${esc(who.id ? (subtitle(who) || fmtPhone(c.phone)) : '')}</div>
    <div class="st" id="cs-st">${callStatusText()}</div>
    <div class="from">${c.from ? `from ${esc(fmtPhone(c.from))}` : ''}${s ? ` · call ${s.i + 1} of ${s.queue.length}` : ''}${c.digits ? ` · ${esc(c.digits)}` : ''}</div>
    ${c.script && S.cfg.script ? `<div class="script">${esc(S.cfg.script)}</div>` : ''}
    ${!c.script && !c.pad && !c.showNotes && who.id ? callContext(who, c.info) : ''}
    ${c.pad
      ? `<div class="cs-keys">${KEYS.map(([k, sub]) => `<button class="key" data-a="dtmf" data-k="${k}"><b>${k}</b><small>${sub}</small></button>`).join('')}</div>`
      : `<div class="cgrid">
          <button class="cbtn ${c.muted ? 'on' : ''}" data-a="mute"><i>${c.muted ? I.micOff : I.mic}</i>${c.muted ? 'Unmute' : 'Mute'}</button>
          <button class="cbtn" data-a="pad"><i>${I.keypad}</i>Keypad</button>
          <button class="cbtn rec ${c.recording ? 'on' : ''}" data-a="record" ${c.live && S.cfg.recordMode !== 'off' ? '' : 'disabled'}><i>${I.rec}</i>${c.recording ? 'Recording' : 'Record'}</button>
          <button class="cbtn ${c.script ? 'on' : ''}" data-a="script" ${S.cfg.script ? '' : 'disabled'}><i>${I.doc}</i>Script</button>
          <button class="cbtn" data-a="callNotes"><i>${I.edit}</i>Notes</button>
          <button class="cbtn ${S.cheat ? 'on' : ''}" data-a="openCheat"><i>${I.doc}</i>Cheat</button>
        </div>`}
    ${c.pad ? '<button class="btn ghost" style="color:#fff;margin-top:10px" data-a="pad">Hide keypad</button>' : ''}
    ${s && c.direction !== 'inbound' ? `<button class="runpause ${s.paused ? 'on' : ''}" data-a="togglePauseRun">${s.paused ? '⏸ Paused after this call · tap to undo' : '⏸ Pause after this call'}</button>` : ''}
    ${c.showNotes ? `<textarea id="liveNotes" class="input" style="margin-top:14px;max-width:520px;background:rgba(255,255,255,.1);color:#fff;border-color:transparent" placeholder="Type notes while you talk…" data-m="liveNotes">${esc(c.notes || '')}</textarea>` : ''}
    <button class="hangup" data-a="hangup" aria-label="End call">${I.phoneFill}</button>
    ${cheatView()}
  </div>`;
}
// 2026-11-27: the call cheat sheets (public/cheat/*.html — put your own script in them) over the call screen
function cheatView() {
  if (!S.cheat) return '';
  const tab = (k, l) => `<button class="${S.cheat === k ? 'on' : ''}" data-a="cheatTab" data-v="${k}">${l}</button>`;
  return `<div class="cheat">
    <div class="cheat-top">${tab('owner', 'Owner')}${tab('gatekeeper', 'Gatekeeper')}<button class="cheat-x" data-a="closeCheat" aria-label="Close">${I.x}</button></div>
    <iframe src="/cheat/${S.cheat}.html" title="Cheat sheet"></iframe>
  </div>`;
}

// what the lead-list signal codes mean, in plain words
const SIGNALS = {
  hiring: 'Hiring', storm_insurance: 'Storm / insurance work', multi_location: 'Several locations', call_tracking: 'Uses call tracking',
  lead_form: 'Has a lead form', meta_pixel: 'Runs Facebook ads', financing: 'Offers financing', commercial: 'Does commercial',
};
const signalChips = (c, cls = 'tag') => String(c.signals || '').split(',').map((x) => x.trim()).filter(Boolean)
  .map((x) => `<span class="${cls}">${esc(SIGNALS[x] || x.replace(/_/g, ' '))}</span>`).join('');

/** the last real call with this contact, in one line */
function lastCallLine(info) {
  const cl = info && info.calls && info.calls[0];
  if (!cl) return '';
  return `${whenLabel(cl.started_at, false)}: ${callLine(cl)}${cl.notes ? ` — “${cl.notes}”` : ''}`;
}

/** 2026-11-20: what happened on every call so far, in one line: "3 calls before · owner once · gatekeeper twice" */
function historySummary(info) {
  const calls = ((info && info.calls) || []).filter((cl) => cl.outcome !== 'Text');
  if (!calls.length) return '';
  const n = (k) => calls.filter((cl) => cl.reached === k).length;
  const times = (x) => (x === 1 ? 'once' : x === 2 ? 'twice' : `${x}×`);
  const bits = [`${calls.length} call${calls.length === 1 ? '' : 's'} before`];
  if (n('owner')) bits.push(`talked to the owner ${times(n('owner'))}`);
  if (n('gatekeeper')) bits.push(`gatekeeper ${times(n('gatekeeper'))}`);
  if (n('ai')) bits.push(`AI receptionist ${times(n('ai'))}`);
  const none = calls.filter((cl) => cl.outcome !== 'Connected' || cl.reached === 'none' || !cl.reached).length;
  if (none) bits.push(`no answer ${times(none)}`);
  return bits.join(' · ');
}

// ── 2026-11-25: tags, "Before you dial", Claude Notes ─────────────────────────
const tagsOf = (c) => String((c && c.tags) || '').split(',').map((t) => t.trim()).filter(Boolean);
/** every tag used on any contact, most used first — the picker's suggestions */
function allTags() {
  const n = {};
  for (const c of S.contacts) for (const t of tagsOf(c)) n[t] = (n[t] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b));
}
/** a call note says "Claude …" after Claude last wrote advice → still waiting for Claude */
function waitingForClaude(c, info) {
  const since = c.claude_notes_at ? new Date(c.claude_notes_at) : null;
  return ((info && info.calls) || []).some((cl) => /\bclaude\b/i.test(cl.notes || '') && (!since || new Date(cl.started_at) > since));
}
/** tags + picker, Before you dial, Claude Notes. dark = on the green/dark ringing screen */
function prepBlock(c, info, dark) {
  const tags = tagsOf(c);
  const open = S.tagFor === c.id;
  const box = dark ? 'cs-box' : 'pc-box';
  const chip = dark ? 'cs-chip' : 'tag';
  const sugg = open ? allTags().filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase())) : [];
  return `<div class="prep">
    <div class="tagrow">
      ${tags.map((t) => `<button class="${chip} tagchip" data-a="tagRemove" data-id="${c.id}" data-v="${esc(t)}" title="Tap to remove">${esc(t)}${open ? ' ✕' : ''}</button>`).join('')}
      <button class="${chip} tagadd" data-a="tagOpen" data-id="${c.id}">${open ? 'Done' : '+ Tag'}</button>
    </div>
    ${open ? `<div class="tagpick">
      ${sugg.map((t) => `<button class="${chip}" data-a="tagAdd" data-id="${c.id}" data-v="${esc(t)}">+ ${esc(t)}</button>`).join('')}
      <div class="tagnew"><input class="input" placeholder="New tag, e.g. Press 1" value="${esc(S.tagDraft || '')}" data-m="tagDraft" maxlength="40"><button class="btn sm" data-a="tagNew" data-id="${c.id}">Add</button></div>
    </div>` : ''}
    ${c.brief ? `<div class="${box} brief"><b>Before you dial</b>${esc(c.brief)}</div>` : ''}
    ${c.claude_notes ? `<div class="${box} claude"><b>Claude Notes${c.claude_notes_at ? ` · ${esc(whenLabel(c.claude_notes_at, false))}` : ''}</b>${esc(c.claude_notes)}</div>` : ''}
    ${waitingForClaude(c, info) ? `<div class="${box} claude wait"><b>Claude Notes</b>You asked Claude something in a call note. Say "check my calls" and the answer lands here.</div>` : ''}
  </div>`;
}
async function setTags(id, tags) {
  const c = contactById(id); if (!c) return;
  if (S.preview) S.preview.hold = true;
  await saveContact(c.id, { tags: tags.join(', ') });
}

function callContext(c, info) {
  const sig = signalChips(c, 'cs-chip');
  const sum = historySummary(info);
  // the last 3 calls, newest first, each with what was said
  const recent = ((info && info.calls) || []).slice(0, 3)
    .map((cl) => `${whenLabel(cl.started_at, false)}: ${callLine(cl)}${cl.notes && cl.outcome !== 'Text' ? ` — “${cl.notes}”` : ''}`);
  const fresh = info && !(info.calls || []).length;
  return `<div class="cs-ctx">
    ${prepBlock(c, info, true)}
    ${sig ? `<div class="cs-chips">${sig}</div>` : ''}
    ${fresh ? '<div><b>First call</b> Never called before</div>' : ''}
    ${sum ? `<div class="cs-sum">${esc(sum)}</div>` : ''}
    ${recent.map((r, i) => `<div><b>${i ? '' : 'Last time'}</b>${i ? '<span class="cs-older">' : ''}${esc(r)}${i ? '</span>' : ''}</div>`).join('')}
    ${c.next_note ? `<div><b>Reminder</b> ${esc(c.next_note)}</div>` : ''}
    ${c.notes ? `<div><b>Notes</b> ${esc(c.notes)}</div>` : ''}
  </div>`;
}

/** every past call, newest first, with its full note (2026-11-25: "elaborated notes" before dialing) */
function pastCalls(info) {
  const calls = ((info && info.calls) || []).filter((cl) => cl.outcome !== 'Text');
  if (!calls.length) return '';
  const sum = historySummary(info);
  return `<div class="pc-box"><b>${esc(sum || 'Calls before')}</b>${calls.map((cl) =>
    `<div class="pc-call"><span class="pc-when">${esc(whenLabel(cl.started_at, false))}</span> ${esc(callLine(cl))}${cl.notes ? `<div class="pc-note">${esc(cl.notes)}</div>` : ''}</div>`).join('')}</div>`;
}

function previewView() {
  const p = S.preview;
  const s = S.session;
  const c = S.contacts.find((x) => x.id === p.id);
  if (!c || !s) return '';
  const tz = theirTz(c);
  const h = tz ? hourIn(tz) : null;
  const okHour = h === null || (h >= 8 && h < 21);
  const why = c.next_at && c.stage !== 'New' ? dueMeta(c) : `<span class="tag blue">New</span>${c.tier ? ` <span class="tag">Tier ${esc(c.tier)}</span>` : ''}`;
  const last = lastCallLine(p.info);
  return `<div class="precall" data-a="holdPreview">
    <div class="pc-top">
      <span class="small muted">Call ${s.i + 1} of ${s.queue.length}</span>
      <button class="btn sm" data-a="stopSession">Stop</button>
    </div>
    ${p.last ? `<div class="pc-last"><span>${esc(p.last.label)} · ${esc(p.last.name)}</span>${p.last.callId && !p.last.vm ? `<button class="btn sm" data-a="markVm">Left voicemail</button>` : (p.last.vm ? '<span class="small">✓ voicemail</span>' : '')}</div>` : ''}
    <div class="pc-card">
      <div class="pc-head">${avatar(c)}<div style="min-width:0"><div class="pc-name">${esc(title(c))}</div>
        <div class="small" style="color:var(--ink2)">${esc([c.name ? c.title : '', c.name ? c.company : ''].filter(Boolean).join(', '))}</div></div></div>
      <div class="pc-meta">${why}</div>
      <div class="pc-row">${esc([c.city, c.state].filter(Boolean).join(', '))}${tz ? ` · <span style="color:${okHour ? 'var(--green)' : 'var(--red)'}">${timeOf(new Date(), tz)} there${okHour ? '' : ' (outside calling hours)'}</span>` : ''}</div>
      ${signalChips(c) ? `<div class="pc-chips">${signalChips(c)}</div>` : ''}
      ${prepBlock(c, p.info, false)}
      ${pastCalls(p.info) || (last ? `<div class="pc-box"><b>Last time</b>${esc(last)}</div>` : (p.info ? '<div class="pc-box muted">Never called before</div>' : ''))}
      ${c.next_note ? `<div class="pc-box"><b>Reminder</b>${esc(c.next_note)}</div>` : ''}
      ${c.notes ? `<div class="pc-box"><b>Notes</b>${esc(c.notes)}</div>` : ''}
      <div class="pc-row muted">${esc(fmtPhone(c.phone))}${linkedinUrl(c) ? ` · <a href="${esc(linkedinUrl(c))}" target="_blank" rel="noopener">${c.linkedin ? 'LinkedIn profile' : 'Find on LinkedIn'} ↗</a>` : ''}</div>
    </div>
    <div class="pc-actions">
      <button class="btn" data-a="skipSession">Skip</button>
      ${p.paused ? '<button class="btn" data-a="resumeRun">Resume</button>' : p.fresh ? '' : `<button class="btn" data-a="pausePreview">${p.hold ? 'Resume' : 'Pause'}</button>`}
      <button class="btn go" data-a="callPreview">${I.phoneFill} Call</button>
    </div>
    <div class="pc-count small muted" id="pv-count">${previewCountText()}</div>
  </div>`;
}

function postView() {
  const p = S.post;
  const a = p.after;
  return `<div class="countdown">
    <div class="grow"><div style="font-weight:600">${esc(p.label)}</div><div class="small" style="opacity:.7">${esc(a.contact ? title(a.contact) : fmtPhone(a.phone))} · next try set automatically</div></div>
    ${a.callId && !p.vm ? '<button class="btn sm" data-a="postVm">Voicemail</button>' : ''}
    <button class="btn sm" data-a="postCallback">Call back…</button>
    <button class="iconbtn" style="color:inherit" data-a="postClose" aria-label="Close">${I.x}</button>
  </div>`;
}

// ── sheets ────────────────────────────────────────────────────────────────────
function quickTimes(c) {
  const tz = theirTz(c) || MY_TZ;
  const base = new Date();
  const at = (days, hour) => {
    const d = new Date(base.getTime() + days * 86400000);
    const key = toLocal(d, tz).slice(0, 10);
    return `${key}T${String(hour).padStart(2, '0')}:00`;
  };
  return [['Tomorrow 10am', at(1, 10)], ['Tomorrow 2pm', at(1, 14)], ['In 2 days', at(2, 10)], ['In 3 days', at(3, 10)], ['Next week', at(7, 10)]];
}

function whenPicker(sh, c, label) {
  const tz = theirTz(c);
  const useTz = sh.whenTz === 'their' && tz ? tz : '';
  const value = sh.when ? toLocal(sh.when, useTz || undefined) : '';
  const other = sh.when ? (useTz ? `${timeOf(new Date(sh.when))} ${fmt(new Date(sh.when), { weekday: 'short' })} your time` : (tz ? `${fmt(new Date(sh.when), { weekday: 'short', hour: 'numeric', minute: '2-digit' }, tz)} their time` : '')) : '';
  return `<div class="lbl">${esc(label)}</div>
    <div class="qchips">${quickTimes(c).map(([l, v]) => `<button class="chip ${sh.when && toLocal(sh.when, tz || undefined) === v ? 'on' : ''}" data-a="quickWhen" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="whenrow">
      <input id="when" class="input" type="datetime-local" value="${esc(value)}" data-a-change="when">
      ${tz ? `<button class="chip" data-a="whenTz" title="Switch between their time and yours">${useTz ? 'Theirs' : 'Mine'} ⇄</button>` : ''}
    </div>
    <div class="small muted" style="margin:0 2px 14px;min-height:18px">${esc(other)}</div>`;
}

function sheetView() {
  const sh = S.sheet;
  if (sh.kind === 'after') return afterSheet(sh);
  if (sh.kind === 'next') return nextSheet(sh);
  if (sh.kind === 'date') return dateSheet(sh);
  if (sh.kind === 'edit') return editSheet(sh);
  if (sh.kind === 'add') return addMenuSheet();
  if (sh.kind === 'import') return importSheet(sh);
  if (sh.kind === 'settings') return settingsSheet(sh);
  if (sh.kind === 'stage') return stageSheet(sh);
  return '';
}

// "How did it go?" — answers that need nothing else save on the first tap (marked ⚡ in the
// code below as `instant`). Only a call-back or a Meeting asks one more thing: when.
function afterSheet(sh) {
  const c = sh.contact || { phone: sh.phone };
  const needWhen = sh.result === 'callback' || sh.result === 'leak';
  const talked = sh.reached === 'owner' || sh.reached === 'gatekeeper';
  // number keys 1–9 go to whichever question is waiting for an answer
  let n = 0;
  const opt = (field, v, label, cls = '', instant = false) => {
    const keyed = field === 'reached' ? !talked : talked;
    const k = keyed ? ++n : 0;
    return `<button class="opt ${sh[field] === v ? 'on ' + cls : ''}" data-a="pick" data-f="${field}" data-v="${v}" ${instant ? 'data-instant="1"' : ''} ${k ? `data-key="${k}"` : ''}>${k ? `<i class="kbd">${k}</i>` : ''}${label}</button>`;
  };
  const inSession = Boolean(S.session);
  const head = `<h3>${sh.live ? 'How did it go?' : 'Call back'}</h3>
    <p class="lead">${esc(c.id ? title(c) : fmtPhone(sh.phone))}${sh.live && sh.duration ? ` · ${dur(sh.duration)}` : ''}</p>
    <textarea id="afterNotes" class="input notes-sm" placeholder="${sh.reached === 'gatekeeper' ? 'Best time to catch him? Direct line? Name of who you spoke to…' : 'Notes (optional) — type first, then tap an answer'}" data-m="sheet.notes">${esc(sh.notes)}</textarea>`;
  const pause = inSession ? `<label class="pausebox"><input type="checkbox" data-a-change="pauseAfter" ${sh.pauseAfter ? 'checked' : ''}> Pause the list after this one</label>` : '';

  if (!sh.live) {
    // a missed call, opened from "Call back…": just pick when
    return `${head}${whenPicker(sh, c, 'Call back when?')}
      <div class="sheet-actions"><button class="btn primary" data-a="saveAfter" ${sh.when ? '' : 'disabled'}>Save</button></div>${pause}`;
  }
  return `${head}
    <div class="lbl">Who picked up?</div>
    <div class="opts">
      ${opt('reached', 'noanswer', "Didn't pick up", '', true)}${opt('reached', 'none', 'Voicemail', '', true)}
      ${opt('reached', 'owner', 'Owner', 'good')}${opt('reached', 'gatekeeper', 'Gatekeeper')}${opt('reached', 'wrong', 'Wrong number', 'bad', true)}
      ${opt('reached', 'ai', 'AI picked up', '', true)}${opt('reached', 'menu', 'Phone menu', '', true)}
      ${opt('reached', 'badline', "Bad line / couldn't hear", '', true)}${opt('reached', 'hungup', 'Hung up right away', '', true)}
      ${opt('reached', 'disconnected', 'Number disconnected', 'bad', true)}
    </div>
    ${talked ? `<div class="lbl">What happened?</div><div class="opts">
      ${sh.reached === 'owner' ? opt('result', 'leak', 'Meeting booked', 'good') : ''}
      ${opt('result', 'callback', 'Call back…')}
      ${opt('result', 'none', 'Nothing yet', '', true)}
      ${opt('result', 'not_interested', 'Not interested', 'bad', true)}
      ${opt('result', 'nofit', 'No fit / never call', 'bad', true)}
      ${sh.reached === 'owner' ? opt('result', 'client', 'Client!', 'good', true) : ''}
    </div>` : ''}
    ${needWhen ? `${whenPicker(sh, c, sh.result === 'leak' ? 'Meeting time' : 'Call back when?')}
      <div class="sheet-actions"><button class="btn ${inSession ? 'go' : 'primary'}" data-a="saveAfter" ${sh.when ? '' : 'disabled'}>${inSession && !sh.pauseAfter ? 'Save & next' : 'Save'}</button></div>` : ''}
    ${pause}`;
}

const STAGE_HELP = {
  New: 'Not called yet', Trying: 'Called, no owner conversation yet', Talked: 'Spoke with the owner',
  'Meeting': 'Meeting booked', Client: 'Signed up', 'Not interested': 'Said no — closed',
  'No response': 'Never picked up after 4 tries — closed', 'Do not call': 'No fit, wrong number or asked not to be called',
};
function stageSheet(sh) {
  const c = contactById(sh.contactId) || {};
  const row = (s) => `<button class="row stage-row" data-a="stage" data-v="${s}">
    <span class="stagepill st-${STAGE_TAG[s] || 'grey'}" style="margin:0">${s}</span>
    <span class="grow small muted">${STAGE_HELP[s]}</span>${c.stage === s ? '<b style="color:var(--accent)">✓</b>' : ''}</button>`;
  return `<h3>Stage</h3><p class="lead">${esc(title(c))}</p>
    <div class="card">${['New', 'Trying', 'Talked', 'Meeting', 'Client'].map(row).join('')}</div>
    <div class="lbl" style="margin-top:14px">Closed</div>
    <div class="card">${DEAD.map(row).join('')}</div>`;
}

function nextSheet(sh) {
  const c = S.contacts.find((x) => x.id === sh.contactId) || {};
  return `<h3>Follow-up</h3><p class="lead">${esc(title(c))}</p>
    <div class="lbl">What kind?</div>
    <div class="opts">${['callback', 'followup', 'retry', 'leak'].map((k) => `<button class="opt ${sh.next_kind === k ? 'on' : ''}" data-a="pick" data-f="next_kind" data-v="${k}">${KIND[k]}</button>`).join('')}</div>
    ${whenPicker(sh, c, 'When?')}
    <label class="field"><span>Note (optional)</span><input id="nextNote" class="input" value="${esc(sh.next_note || '')}" data-m="sheet.next_note" placeholder="e.g. ask for Mike"></label>
    <div class="sheet-actions"><button class="btn" data-a="closeSheet">Cancel</button><button class="btn primary" data-a="saveNext" ${sh.when ? '' : 'disabled'}>Save</button></div>`;
}

function dateSheet(sh) {
  const c = S.contacts.find((x) => x.id === sh.contactId) || {};
  return `<h3>${esc(sh.label)}</h3><p class="lead">${esc(title(c))}</p>
    ${whenPicker(sh, c, 'When?')}
    <div class="sheet-actions"><button class="btn" data-a="clearDate">Clear</button><button class="btn primary" data-a="saveDate" ${sh.when ? '' : 'disabled'}>Save</button></div>`;
}

const EDIT_FIELDS = [
  ['name', 'Owner / contact name'], ['company', 'Company'], ['title', 'Title'], ['phone', 'Phone', 'tel'],
  ['other_phones', 'Other phones (comma separated)', 'tel'], ['email', 'Email', 'email'], ['website', 'Website'],
  ['linkedin', 'LinkedIn profile URL', 'url'],
  ['city', 'City'], ['state', 'State (2 letters)'], ['tier', 'Tier (A / B / C)'],
];
function editSheet(sh) {
  return `<h3>${sh.id ? 'Edit contact' : 'New contact'}</h3><p class="lead"></p>
    ${EDIT_FIELDS.map(([k, label, type]) => `<label class="field"><span>${label}</span><input id="e_${k}" class="input" ${type ? `type="${type}"` : ''} value="${esc(sh.v[k] || '')}" data-m="sheet.v.${k}"></label>`).join('')}
    <label class="field"><span>List</span><select id="e_trade" class="input" data-m="sheet.v.trade">
      ${Object.entries(TRADE_TXT).map(([k, l]) => `<option value="${k}" ${(sh.v.trade || S.trade) === k ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label>
    <label class="field"><span>Time zone</span><select id="e_tz" class="input" data-m="sheet.v.timezone">
      ${['', 'Eastern', 'Central', 'Mountain', 'Arizona', 'Pacific', 'Alaska', 'Hawaii'].map((z) => `<option value="${z}" ${sh.v.timezone === z ? 'selected' : ''}>${z || 'From state'}</option>`).join('')}
    </select></label>
    <div class="sheet-actions"><button class="btn" data-a="closeSheet">Cancel</button><button class="btn primary" data-a="saveEdit">Save</button></div>
    ${sh.id ? '<button class="btn danger block" style="margin-top:18px" data-a="deleteContact">Delete contact</button>' : ''}`;
}

function addMenuSheet() {
  return `<h3>Add contacts</h3><p class="lead">Add one by hand, or bring in a spreadsheet (CSV) — lead lists, Apollo exports, anything with a phone column.</p>
    <div class="sheet-actions" style="flex-direction:column">
      <button class="btn primary block" data-a="newContact">${I.plus} Add one contact</button>
      <button class="btn block" data-a="openImport">${I.upload} Import a CSV file</button>
    </div>`;
}

function importSheet(sh) {
  return `<h3>Import CSV</h3>
    <p class="lead">Pick a .csv file. Rows go to your <b>${TRADE_TXT[S.trade]}</b> list (unless the file has a trade column). Numbers already saved are skipped, so importing the same file twice is safe.</p>
    <input id="csvfile" type="file" accept=".csv,text/csv" class="input" data-a-change="csvfile">
    <p class="small" style="min-height:20px;margin:10px 2px">${esc(sh.msg || '')}</p>
    <div class="sheet-actions"><button class="btn" data-a="closeSheet">Close</button><button class="btn primary" data-a="runImport" ${sh.text && !sh.busy ? '' : 'disabled'}>${sh.busy ? 'Importing…' : 'Import'}</button></div>`;
}

function settingsSheet(sh) {
  const v = sh.v;
  return `<h3>Settings</h3><p class="lead">Saved for this app on every device.</p>
    <label class="field"><span>Your calling numbers (one per line). Calls rotate between them, each prospect always sees the same one.</span>
      <textarea id="s_ids" class="input" data-m="sheet.v.callerIds">${esc(v.callerIds)}</textarea></label>
    <button class="btn sm" style="margin:-4px 0 14px" data-a="loadNumbers">Fill in from my ${esc(S.cfg.providerLabel || 'SignalWire')} account</button>
    ${S.cfg.twilioVoiceUrl ? `<div class="card pad" style="margin-bottom:14px"><div class="small muted" style="margin-bottom:6px">Twilio: paste this as the <b>Voice URL</b> (HTTP POST) of your TwiML App. It only works on the online (https) app.</div><code style="word-break:break-all;font-size:12px">${esc(S.cfg.twilioVoiceUrl)}</code></div>` : ''}
    <div class="grid2">
      <label class="field"><span>Calls per day target</span><input id="s_t" class="input" type="number" min="1" value="${esc(v.dailyTarget)}" data-m="sheet.v.dailyTarget"></label>
      <label class="field"><span>Owner talks goal</span><input id="s_g" class="input" type="number" min="1" value="${esc(v.ownerGoal)}" data-m="sheet.v.ownerGoal"></label>
    </div>
    <label class="field"><span>Call recording</span><select id="s_r" class="input" data-m="sheet.v.recordMode">
      <option value="one-party" ${v.recordMode === 'one-party' ? 'selected' : ''}>Auto-record, except all-party-consent states</option>
      <option value="ask" ${v.recordMode === 'ask' ? 'selected' : ''}>Only when I press Record</option>
      <option value="off" ${v.recordMode === 'off' ? 'selected' : ''}>Never record</option>
    </select></label>
    <label class="field"><span>Pre-call card for contacts called before (new contacts dial straight away)</span><select id="s_pv" class="input" data-m="sheet.v.previewSecs">
      ${[[15, 'Dial after 15 seconds'], [20, 'Dial after 20 seconds'], [30, 'Dial after 30 seconds']].map(([n, l]) => `<option value="${n}" ${Math.max(15, Number(v.previewSecs) || 0) === n ? 'selected' : ''}>${l}</option>`).join('')}
    </select><span class="small muted">Tap Pause on the card to hold it as long as you need.</span></label>
    <label class="field"><span>Background-noise filter (this phone only)</span><select id="s_nf" class="input" data-m="sheet.v.noiseFilter">
      <option value="off" ${v.noiseFilter !== 'on' ? 'selected' : ''}>Off: clearer voice (recommended)</option>
      <option value="on" ${v.noiseFilter === 'on' ? 'selected' : ''}>On: for noisy rooms, voice can sound muffled</option>
    </select></label>
    <div class="lbl" style="margin-top:6px">Notifications</div>
    <div class="card pad" style="margin-bottom:14px">
      <div class="small muted" style="margin-bottom:10px">Call-back times, Meetings (15 min before), missed calls, voicemails and new leads added by your scripts. ${/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, add the app to your Home Screen first.' : ''}</div>
      ${S.pushOn
        ? '<div class="nexts"><span style="flex:1;font-weight:600;color:var(--green)">✓ On for this device</span><button class="btn sm" data-a="testPush">Send a test</button></div>'
        : '<button class="btn primary block" data-a="enablePush">Turn on notifications</button>'}
      ${S.cfg.tickUrl && /^https:/.test(S.cfg.tickUrl) ? `<div class="small muted" style="margin-top:10px">On a free host that sleeps, have cron-job.org open this every 5 minutes so reminders still fire:</div><code style="word-break:break-all;font-size:12px">${esc(S.cfg.tickUrl)}</code>` : ''}
    </div>
    <div class="lbl">Incoming calls</div>
    <div class="card pad" style="margin-bottom:14px">
      ${S.cfg.inbound === false ? `<p class="small muted" style="margin:0">Incoming calls, voicemail and texts work with SignalWire only for now. You're calling through ${esc(S.cfg.providerLabel)}.</p>` : `<div class="small muted" style="margin-bottom:10px">When someone calls your number, the app rings. Not answered → they hear this and can leave a voicemail.</div>
      <label class="field"><span>Voicemail greeting (read out by a computer voice)</span>
        <textarea id="s_gr" class="input" data-m="sheet.v.greeting" placeholder="Hi, you've reached Alex…">${esc(v.greeting)}</textarea></label>
      <label class="field"><span>Ring the app for</span><select id="s_rs" class="input" data-m="sheet.v.ringSeconds">
        ${[15, 20, 25, 30].map((n) => `<option value="${n}" ${Number(v.ringSeconds) === n ? 'selected' : ''}>${n} seconds</option>`).join('')}
      </select></label>
      <button class="btn block" data-a="setupInbound">Send my number's calls + texts to this app</button>`}
      ${sh.inboundMsg ? `<p class="small" style="margin:8px 2px 0">${esc(sh.inboundMsg)}</p>` : ''}
    </div>
    <label class="field"><span>Call script (shows on the call screen under "Script")</span>
      <textarea id="s_sc" class="input" style="min-height:140px" data-m="sheet.v.script">${esc(v.script)}</textarea></label>
    <div class="sheet-actions"><button class="btn" data-a="closeSheet">Cancel</button><button class="btn primary" data-a="saveSettings">Save</button></div>
    <div class="sheet-actions" style="margin-top:18px"><button class="btn" data-a="testSound">Test sound & mic</button><button class="btn danger" data-a="logout">Sign out</button></div>`;
}

// ══════════════════════════════════════════════════════════════════════════════
//  ACTIONS
// ══════════════════════════════════════════════════════════════════════════════
// Back button / swipe-back closes the top layer (sheet, then contact) instead of leaving the app.
let layers = 0, popping = 0;
function pushLayer() { layers++; try { history.pushState({ sp: layers }, ''); } catch (_) {} }
function popLayer() { if (layers > 0) { layers--; popping++; try { history.back(); } catch (_) { popping--; } } }
window.addEventListener('popstate', () => {
  if (popping > 0) { popping--; return; }
  if (layers > 0) layers--;
  if (S.sheet) { S.sheet = null; render(); return; }
  if (S.openId) { S.openId = null; S.detail = null; render(); }
});

const anim = { sheet: false, detail: false };
function openSheet(sh) { const had = !!S.sheet; S.sheet = sh; if (!had) { pushLayer(); anim.sheet = true; } render(); }
function closeSheet(silent) { if (!S.sheet) return; S.sheet = null; popLayer(); if (!silent) render(); }
function openDetail(id) {
  const had = !!S.openId;
  S.openId = id; S.detail = S.contacts.find((c) => c.id === id) || null;
  if (!had) { pushLayer(); anim.detail = true; }
  render(); loadDetail(id);
}
function closeDetail() { if (!S.openId) return; S.openId = null; S.detail = null; popLayer(); render(); }

function setPath(path, value) {
  const parts = path.split('.');
  let o = S;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = value;
}

async function saveContact(id, fields, msg) {
  try {
    const c = await api('PUT', `/api/contacts/${id}`, fields);
    patchLocal(c);
    if (msg) toast(msg);
    render();
    api('GET', tq('/api/today')).then((t) => { S.today = t; render(); }).catch(() => {});
    return c;
  } catch (e) { toast(e.message, 'error'); return null; }
}

function contactById(id) { return S.contacts.find((c) => c.id === Number(id)) || null; }

const A = {
  async setTrade(el) {
    const t = TRADE_TXT[el.dataset.v] ? el.dataset.v : 'roofing';
    if (t === S.trade || S.session || S.call || S.preview) return;
    S.trade = t; localSet('trade', t); applyTrade();
    S.contacts = []; S.today = null; S.calls = []; S.stats = null; S.filter = 'Active'; S.hist = null;
    if (S.openId) closeDetail();
    render();
    await refresh();
    if (S.view === 'stats') loadStats();
    if (S.view === 'recents') loadHistory('first');
  },
  tab(el) { S.view = el.dataset.v; localSet('view', S.view); if (S.view === 'stats') loadStats(); if (S.view === 'recents') loadHistory(S.hist && !S.hist.search ? 'refresh' : 'first'); render(); window.scrollTo(0, 0); },
  histOlder() { loadHistory('older'); },
  reconnect() { connectPhone(); },
  settings() {
    openSheet({ kind: 'settings', v: { callerIds: S.cfg.callerIds.join('\n'), dailyTarget: S.cfg.dailyTarget, ownerGoal: S.cfg.ownerGoal, recordMode: S.cfg.recordMode, previewSecs: S.cfg.previewSecs, script: S.cfg.script, greeting: S.cfg.greeting || '', ringSeconds: S.cfg.ringSeconds || 20, noiseFilter: noiseFilterOn() ? 'on' : 'off' } });
  },
  open(el) { openDetail(Number(el.dataset.id)); },
  closeDetail() { closeDetail(); },
  call(el) { const c = contactById(el.dataset.id); if (c) startCall(c.phone, c); },
  dialNumber(el) { startCall(el.dataset.phone, el.dataset.cid ? contactById(el.dataset.cid) : null); },
  filter(el) { S.filter = el.dataset.v; render(); },
  recFilter(el) { S.recFilter = el.dataset.v; render(); },
  pipeline(el) { S.view = 'contacts'; S.filter = FILTERS.includes(el.dataset.v) ? el.dataset.v : 'Closed'; render(); window.scrollTo(0, 0); },
  // tapping outside closes a sheet — except "how did the call go?", which needs an answer
  scrim(el, ev) { if (ev.target === el && !(S.sheet && S.sheet.kind === 'after' && !S.sheet.manual)) closeSheet(); },
  closeSheet() { closeSheet(); },

  // keypad
  kp(el) { S.kp += el.dataset.k; render(); },
  kpDel() { S.kp = S.kp.slice(0, -1); render(); },
  kpCall() { if (S.kp) startCall(S.kp); },
  addFromKeypad() { openSheet({ kind: 'edit', id: null, v: { phone: S.kp, trade: S.trade } }); },

  // incoming
  answerIncoming() { answerIncoming(); },
  declineIncoming() { declineIncoming(); },

  // call screen
  hangup() { hangup(); },
  mute() { toggleMute(); },
  pad() { S.call.pad = !S.call.pad; render(); },
  dtmf(el) { sendDigit(el.dataset.k); },
  record() { toggleRecord(); },
  script() { S.call.script = !S.call.script; render(); },
  openCheat() { S.cheat = S.cheat || 'owner'; render(); },
  cheatTab(el) { S.cheat = el.dataset.v; render(); },
  closeCheat() { S.cheat = null; render(); },
  callNotes() { S.call.showNotes = !S.call.showNotes; render(); if (S.call.showNotes) setTimeout(() => $('#liveNotes') && $('#liveNotes').focus(), 50); },

  // calling runs
  startSession() { startSession(); },
  startNewRun() { startNewRun(); },
  tagOpen(el) {
    const id = Number(el.dataset.id);
    S.tagFor = S.tagFor === id ? null : id; S.tagDraft = '';
    if (S.preview) S.preview.hold = true;
    render();
  },
  tagAdd(el) { const c = contactById(el.dataset.id); if (c) setTags(c.id, [...tagsOf(c), el.dataset.v]); },
  tagNew(el) {
    const c = contactById(el.dataset.id); const t = String(S.tagDraft || '').trim();
    if (!c || !t) return;
    S.tagDraft = '';
    setTags(c.id, [...tagsOf(c), t]);
  },
  tagRemove(el) {
    const c = contactById(el.dataset.id); if (!c) return;
    if (S.tagFor !== c.id) { A.tagOpen(el); return; } // first tap opens editing; tap again (✕) removes
    setTags(c.id, tagsOf(c).filter((t) => t !== el.dataset.v));
  },
  stopSession() { stopSession(false); toast('Stopped. Tap Call today to carry on where you left off.'); },
  skipSession() { if (S.call || !S.session) return; S.session.i++; showPreview(null); },
  callPreview() { callPreview(); },
  holdPreview(el, ev) {
    // touching the card (not a button on it) stops the auto-dial countdown
    if (S.preview && !S.preview.fresh && !ev.target.closest('button,input,a') && !S.preview.hold) { S.preview.hold = true; render(); }
  },
  togglePauseRun() { if (S.session) { S.session.paused = !S.session.paused; render(); } },
  resumeRun() {
    const s = S.session, p = S.preview; if (!s) return;
    s.paused = false;
    if (!p) return render();
    if (p.fresh) { callPreview(); return; }
    p.paused = false; p.hold = false; p.left = 15; render();
  },
  pausePreview() {
    const p = S.preview; if (!p || p.fresh) return;
    p.hold = !p.hold;
    if (!p.hold && p.left <= 0) p.left = 15; // resuming after a long read: a fresh 15 s
    render();
  },
  async markVm() {
    const last = S.preview && S.preview.last;
    if (!last || !last.callId) return;
    try { await api('PATCH', `/api/calls/${last.callId}`, { outcome: 'Voicemail' }); last.vm = true; render(); } catch (e) { toast(e.message, 'error'); }
  },
  async postVm() {
    const p = S.post; if (!p || !p.after.callId) return;
    try { await api('PATCH', `/api/calls/${p.after.callId}`, { outcome: 'Voicemail' }); p.vm = true; render(); } catch (e) { toast(e.message, 'error'); }
  },
  postCallback() {
    const p = S.post; if (!p) return;
    hidePost();
    const sh = { ...p.after, kind: 'after', result: 'callback' };
    sh.when = fromLocal(quickTimes(sh.contact || {})[0][1], theirTz(sh.contact) || undefined).toISOString();
    openSheet(sh);
  },
  postClose() { hidePost(); render(); },

  // after-call + pickers
  pick(el) {
    const sh = S.sheet; const f = el.dataset.f; const v = el.dataset.v;
    if (f === 'reached' && sh.reached !== v) { sh.result = 'none'; sh.when = ''; }
    sh[f] = v;
    if (f === 'result' && (v === 'callback' || v === 'leak') && !sh.when) sh.when = fromLocal(quickTimes(sh.contact || {})[0][1], theirTz(sh.contact) || undefined).toISOString();
    if (el.dataset.instant) { if (f === 'reached') sh.result = 'none'; A.saveAfter(); return; }
    render();
  },
  quickWhen(el) {
    const sh = S.sheet;
    const c = sh.contact || contactById(sh.contactId) || {};
    sh.when = fromLocal(el.dataset.v, theirTz(c) || undefined).toISOString();
    render();
  },
  whenTz() { S.sheet.whenTz = S.sheet.whenTz === 'their' ? 'mine' : 'their'; render(); },
  async saveAfter() {
    const sh = S.sheet;
    if (!sh || sh.saving) return;
    sh.saving = true;
    if (sh.unsavedKey) {
      // the call itself is still waiting on this device → put the answer on it and send both together
      const list = outbox();
      const it = list.find((x) => x.key === sh.unsavedKey);
      if (it) {
        it.body = { ...it.body, reached: sh.live ? sh.reached : 'none', result: sh.result, when: sh.when || null, notes: sh.notes };
        it.hold = false;
        setOutbox(list);
      }
    } else if (sh.manual) {
      try {
        const r = await api('POST', '/api/calls', { contact_id: sh.contact.id, phone: sh.phone, outcome: 'Connected', duration: 0, reached: sh.reached, result: sh.result, when: sh.when || null, notes: sh.notes });
        if (r.contact) patchLocal(r.contact);
      } catch (e) { sh.saving = false; toast(e.message, 'error'); return; }
    } else if (sh.callId) {
      try {
        const body = { reached: sh.live ? sh.reached : 'none', result: sh.result, when: sh.when || null, notes: sh.notes };
        if (sh.live && sh.reached === 'gatekeeper' && sh.notes) body.addToNotes = true; // best time / direct line stays on the contact
        if (!sh.live && sh.outcome) body.outcome = sh.outcome;
        const r = await api('PATCH', `/api/calls/${sh.callId}`, body);
        if (r.contact) patchLocal(r.contact);
      } catch (e) { sh.saving = false; toast(e.message, 'error'); return; }
    }
    closeSheet(true);
    const who = { owner: 'Owner', gatekeeper: 'Gatekeeper' }[sh.reached] || '';
    const saidWhat = sh.reached === 'wrong' ? 'Wrong number — won\'t call again'
      : sh.live && sh.reached === 'none' ? 'Voicemail — next try set'
      : sh.reached === 'ai' ? 'AI receptionist — next try set'
      : sh.reached === 'disconnected' ? 'Number disconnected — closed. Look for another number'
      : ['noanswer', 'menu', 'badline', 'hungup'].includes(sh.reached) ? `${REACHED_TXT[sh.reached]} — next try set`
      : ({ leak: 'Meeting booked 🎉', client: 'New client 🎉', callback: `Call back ${whenLabel(sh.when)}`, not_interested: 'Not interested — closed', nofit: 'No fit — closed' }[sh.result]
        || (sh.reached === 'owner' ? 'Owner — follow up in 2 days' : 'Gatekeeper — next try set'))
        .replace(/^/, who && ['leak', 'callback', 'not_interested', 'nofit'].includes(sh.result) ? `${who}: ` : '');
    if (S.session && sh.fromRun) {
      if (sh.pauseAfter) { S.session.i++; S.session.done++; stopSession(false); toast(`${saidWhat}. List paused.`); }
      else nextInSession({ label: saidWhat, name: sh.contact ? title(sh.contact) : fmtPhone(sh.phone) });
    } else { toast(saidWhat); render(); }
    refresh();
  },
  editCall(el) {
    const cl = ((S.detail && S.detail.calls) || []).find((x) => x.id === Number(el.dataset.id));
    if (!cl) return;
    openSheet({ kind: 'after', callId: cl.id, contact: S.detail, phone: cl.phone, outcome: cl.outcome, duration: cl.duration, live: true, reached: cl.reached || '', result: cl.result || 'none', when: '', whenTz: 'their', notes: cl.notes || '' });
  },
  logManual() {
    // a call made from another phone — same sheet, but nothing is saved until you press Save
    const c = contactById(S.openId);
    if (c) openSheet({ kind: 'after', manual: true, callId: null, contact: c, phone: c.phone, outcome: 'Connected', duration: 0, live: true, reached: '', result: 'none', when: '', whenTz: 'their', notes: '' });
  },

  // contact page
  toggleAllNew() { S.allNew = !S.allNew; render(); },
  togglePlanBlock(el) { const k = el.dataset.k; S.planOpen[k] = !el.closest('.card').querySelector('.row'); render(); },
  toggleAllHist() { S.allHist = !S.allHist; render(); },
  stagePicker() { openSheet({ kind: 'stage', contactId: S.openId }); },
  stage(el) {
    const id = (S.sheet && S.sheet.contactId) || S.openId;
    closeSheet(true);
    saveContact(id, { stage: el.dataset.v }, `Stage: ${el.dataset.v}`);
  },
  setNext() {
    const c = contactById(S.openId); if (!c) return;
    openSheet({ kind: 'next', contactId: c.id, when: c.next_at || '', whenTz: 'their', next_kind: c.next_kind || 'callback', next_note: c.next_note || '' });
  },
  clearNext() { saveContact(S.openId, { next_at: null, next_kind: '', next_note: '' }, 'Follow-up cleared'); },
  async saveNext() {
    const sh = S.sheet;
    const fields = { next_at: sh.when, next_kind: sh.next_kind, next_note: sh.next_note || '' };
    if (sh.next_kind === 'leak') { fields.leak_at = sh.when; fields.stage = 'Meeting'; }
    closeSheet(true);
    await saveContact(sh.contactId, fields, 'Follow-up saved');
  },
  setLeak() { const c = contactById(S.openId); openSheet({ kind: 'date', field: 'leak_at', label: 'Meeting time', contactId: c.id, when: c.leak_at || '', whenTz: 'their' }); },
  setReview() { const c = contactById(S.openId); openSheet({ kind: 'date', field: 'review_at', label: '15-minute call', contactId: c.id, when: c.review_at || '', whenTz: 'their' }); },
  async saveDate() { const sh = S.sheet; closeSheet(true); await saveContact(sh.contactId, { [sh.field]: sh.when }, 'Saved'); },
  async clearDate() { const sh = S.sheet; closeSheet(true); await saveContact(sh.contactId, { [sh.field]: null }, 'Cleared'); },
  toggle(el) { const c = contactById(S.openId); const f = el.dataset.f; saveContact(c.id, { [f]: !c[f] }); },
  edit() {
    const c = contactById(S.openId); if (!c) return;
    openSheet({ kind: 'edit', id: c.id, v: Object.fromEntries([...EDIT_FIELDS.map(([k]) => [k, c[k] || '']), ['timezone', c.timezone || ''], ['trade', c.trade || 'roofing']]) });
  },
  async saveEdit() {
    const sh = S.sheet;
    const v = { ...sh.v, phone: toE164(sh.v.phone) };
    try {
      const c = sh.id ? await api('PUT', `/api/contacts/${sh.id}`, v) : await api('POST', '/api/contacts', v);
      patchLocal(c);
      closeSheet(true);
      toast(sh.id ? 'Saved' : 'Contact added');
      if (!sh.id) openDetail(c.id); else render();
      refresh();
    } catch (e) {
      if (e.status === 409 && e.body && e.body.id) { closeSheet(true); toast(e.message); openDetail(e.body.id); return; }
      toast(e.message, 'error');
    }
  },
  async deleteContact() {
    const sh = S.sheet;
    if (!confirm('Delete this contact and their recordings? Their call history stays in Recents.')) return;
    try {
      await api('DELETE', `/api/contacts/${sh.id}`);
      S.contacts = S.contacts.filter((c) => c.id !== sh.id);
      closeSheet(true); closeDetail(); toast('Contact deleted'); refresh();
    } catch (e) { toast(e.message, 'error'); }
  },
  addMenu() { openSheet({ kind: 'add' }); },
  newContact() { S.sheet = { kind: 'edit', id: null, v: { trade: S.trade } }; render(); },
  openImport() { S.sheet = { kind: 'import', text: '', msg: '' }; render(); },
  async runImport() {
    const sh = S.sheet;
    sh.busy = true; render();
    try {
      const r = await api('POST', '/api/import', { csv: sh.text, source: sh.name || 'csv', trade: S.trade });
      sh.msg = `Added ${r.added}. Already saved: ${r.skipped}. Rows without a phone: ${r.noPhone}.`;
      refresh();
    } catch (e) { sh.msg = e.message; }
    sh.busy = false; sh.text = ''; render();
  },

  // settings
  async loadNumbers() {
    try {
      const nums = await api('GET', '/api/numbers');
      if (!nums.length) return toast(`No numbers found on the ${S.cfg.providerLabel || 'phone'} account`);
      S.sheet.v.callerIds = nums.map((n) => n.number).join('\n');
      render();
    } catch (e) { toast(e.message, 'error'); }
  },
  async saveSettings() {
    const v = S.sheet.v;
    localSet('noiseFilter', v.noiseFilter === 'on' ? 'on' : 'off'); applyMicPrefs(swClient); // per phone, takes effect on the next call
    try {
      const s = await api('PUT', '/api/settings', { callerIds: v.callerIds, dailyTarget: v.dailyTarget, ownerGoal: v.ownerGoal, recordMode: v.recordMode, previewSecs: v.previewSecs, script: v.script, greeting: v.greeting, ringSeconds: v.ringSeconds });
      S.cfg = { ...S.cfg, ...s };
      closeSheet(true); toast('Settings saved'); refresh();
    } catch (e) { toast(e.message, 'error'); }
  },
  async enablePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') {
      return toast(/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone: Share → Add to Home Screen, open the app from there, then turn this on.' : 'This browser can\'t show notifications.', 'error', 8000);
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return toast('Notifications are blocked — allow them in the browser\'s settings for this site', 'error', 7000);
      const reg = await navigator.serviceWorker.ready;
      const { key } = await api('GET', '/api/push/key');
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64url(key) });
      await api('POST', '/api/push/subscribe', sub.toJSON());
      S.pushOn = true; render();
      await api('POST', '/api/push/test');
    } catch (e) { console.error('[push]', e); toast(`Couldn't turn on notifications: ${e.message}`, 'error', 7000); }
  },
  async testPush() { try { const r = await api('POST', '/api/push/test'); toast(r.sent ? 'Test sent — it should pop up in a few seconds' : 'No device is signed up yet'); } catch (e) { toast(e.message, 'error'); } },
  async setupInbound() {
    const sh = S.sheet;
    sh.inboundMsg = 'Setting up…'; render();
    try {
      const r = await api('POST', '/api/phone/inbound-setup');
      sh.inboundMsg = `Done: calls to ${r.numbers.map(fmtPhone).join(', ')} now ring this app, and texts show up in Recents.`;
    } catch (e) { sh.inboundMsg = e.message; }
    render();
  },
  async testSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [523, 659, 784].forEach((f, i) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = f; g.gain.value = 0.12; o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + i * 0.3); o.stop(ctx.currentTime + i * 0.3 + 0.25);
      });
    } catch (_) {}
    let mic = 'Microphone: unknown';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      mic = `Microphone OK (${s.getAudioTracks()[0].label || 'default'})`;
      s.getTracks().forEach((t) => t.stop());
    } catch (e) { mic = `Microphone BLOCKED — allow it in the browser's site settings`; }
    toast(`Played 3 notes. ${mic}`, 'info', 7000);
  },
  async logout() { await api('POST', '/api/logout').catch(() => {}); location.reload(); },
};

// ── events ────────────────────────────────────────────────────────────────────
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  // a button inside a clickable row only does its own job
  const a = el.dataset.a;
  if (a === 'scrim') { A.scrim(el, ev); return; }
  if (!A[a]) return;
  ev.preventDefault();
  A[a](el, ev);
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  const m = el.dataset && el.dataset.m;
  if (!m) return;
  if (m === 'q') { S.q = el.value; render(); return; }
  if (m === 'hq') { S.hq = el.value; histSearchSoon(); return; }
  if (m === 'kp') { S.kp = el.value.replace(/[^\d+*#]/g, ''); render(); return; }
  if (m === 'liveNotes') { if (S.call) S.call.notes = el.value; return; }
  setPath(m, el.value);
  if (el.tagName === 'SELECT') render();
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.save === 'notes' && S.openId) {
    const c = contactById(S.openId);
    if (c && c.notes !== el.value) saveContact(c.id, { notes: el.value }, 'Notes saved');
    return;
  }
  const a = el.dataset.aChange;
  if (a === 'pauseAfter' && S.sheet) { S.sheet.pauseAfter = el.checked; render(); return; }
  if (a === 'when' && S.sheet) {
    const sh = S.sheet;
    const c = sh.contact || contactById(sh.contactId) || {};
    const tz = sh.whenTz === 'their' ? theirTz(c) : '';
    const d = fromLocal(el.value, tz || undefined);
    sh.when = d ? d.toISOString() : '';
    render();
  }
  if (a === 'csvfile' && S.sheet && el.files && el.files[0]) {
    const f = el.files[0];
    S.sheet.text = await f.text();
    S.sheet.name = /leads|prospect|backup/i.test(f.name) ? 'leads' : 'csv';
    S.sheet.msg = `${f.name} — ready to import`;
    render();
  }
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('[data-f="login"]');
  if (!f) return;
  ev.preventDefault();
  try {
    await api('POST', '/api/login', { password: $('#pw').value });
    S.authed = true;
    await afterLogin();
  } catch (e) { const el = $('#loginErr'); if (el) el.textContent = e.message; }
});

document.addEventListener('keydown', (ev) => {
  if (!S.authed) return;
  const typing = ev.target.matches && ev.target.matches('input, textarea, select');
  if (S.call) {
    if (ev.key === 'Escape') { ev.preventDefault(); hangup(); }
    else if (!typing && /^[0-9*#]$/.test(ev.key)) sendDigit(ev.key);
    return;
  }
  // laptop shortcuts: 1–9 answer "how did it go?", Space/Enter calls from the pre-call card, S skips
  if (S.sheet && S.sheet.kind === 'after' && !typing && /^[1-9]$/.test(ev.key)) {
    const b = $(`.sheet [data-key="${ev.key}"]`);
    if (b) { ev.preventDefault(); b.click(); }
    return;
  }
  if (S.preview && !S.sheet && !typing) {
    if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); callPreview(); return; }
    if (ev.key === 's' || ev.key === 'S') { A.skipSession(); return; }
    if (ev.key === 'Escape') { A.stopSession(); return; }
  }
  if (ev.key === 'Escape') {
    if (S.sheet) { if (!(S.sheet.kind === 'after' && !S.sheet.manual)) closeSheet(); }
    else if (S.openId) closeDetail();
    return;
  }
  if (S.view === 'keypad' && !typing) {
    if (/^[0-9*#+]$/.test(ev.key)) { S.kp += ev.key; render(); }
    else if (ev.key === 'Backspace') { S.kp = S.kp.slice(0, -1); render(); }
    else if (ev.key === 'Enter' && S.kp) startCall(S.kp);
  }
  if (S.view === 'keypad' && ev.target.id === 'kp' && ev.key === 'Enter' && S.kp) startCall(S.kp);
});

// remember whether "Phone numbers & details" is unfolded (the toggle event doesn't bubble)
document.addEventListener('toggle', (ev) => {
  const k = ev.target.dataset && ev.target.dataset.aToggle;
  if (k) S[k === 'more' ? 'moreOpen' : k] = ev.target.open;
}, true);

// webm recordings have no length in their header: nudge the player to find it
document.addEventListener('loadedmetadata', (ev) => {
  const el = ev.target;
  if (el.tagName !== 'AUDIO' || el.duration !== Infinity) return;
  const back = () => { el.removeEventListener('timeupdate', back); el.currentTime = 0; };
  el.addEventListener('timeupdate', back);
  el.currentTime = 1e9;
}, true);

window.addEventListener('beforeunload', (ev) => { if (S.call) { ev.preventDefault(); ev.returnValue = ''; } });

// keep things fresh when you come back to the app (e.g. switched from phone to laptop)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.authed && !S.call) {
    refresh();
    if (S.phone === 'error' || S.phone === 'off') connectPhone();
  }
});

// ── notifications: helpers + opening a contact from one ───────────────────────
function b64url(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}
function openFromLink(url) {
  const m = /contact=(\d+)/.exec(url || location.hash);
  if (!m || !S.authed) return;
  try { history.replaceState(null, '', location.pathname); } catch (_) {}
  openDetail(Number(m[1]));
}
window.addEventListener('hashchange', () => openFromLink());
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.open) openFromLink(ev.data.open); });
}

// ── boot ──────────────────────────────────────────────────────────────────────
async function afterLogin() {
  render();
  // kept calls whose "how did it go?" sheet was lost with the last page: send them as they are
  // (a picked-up one then shows "Edit what happened" on the contact)
  setOutbox(outbox().map((x) => ({ ...x, hold: false })));
  await flushOutbox();
  try { await loadAll(); } catch (e) { toast(e.message, 'error'); }
  render();
  openFromLink();
  connectPhone();
  try {
    const reg = 'serviceWorker' in navigator && 'PushManager' in window ? await navigator.serviceWorker.getRegistration() : null;
    S.pushOn = Boolean(reg && await reg.pushManager.getSubscription() && typeof Notification !== 'undefined' && Notification.permission === 'granted');
  } catch (_) { S.pushOn = false; }
}

(async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try {
    const me = await api('GET', '/api/me');
    S.authed = me.authed; S.needsPassword = me.needsPassword;
  } catch (_) { S.authed = false; }
  S.booted = true;
  if (S.authed) await afterLogin(); else render();
})();
