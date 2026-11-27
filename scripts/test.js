'use strict';
// API smoke test on a throwaway in-memory database:  npm test
process.env.PGLITE_DIR = 'memory://';
process.env.ENV_PATH = '/nonexistent';
delete process.env.DATABASE_URL;
process.env.APP_PASSWORD = 'test-pass';
process.env.APP_API_KEY = 'test-key';
process.env.SIGNALWIRE_RING_ADDRESS = '/private/test?channel=audio';

const assert = require('assert');
const db = require('../src/db');
const L = require('../src/logic');
const app = require('../server');

let base, cookie = '';
const call = async (method, url, body, headers = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  return { status: res.status, json, res };
};

const CSV = `delivered,company,owner_name,owner_title,phone,mobile,city,state,timezone,tier,signals,website,other_phones
2026-10-05,Sample Roofing,Derek Sample,Co-founder,+15735550145,,Eldon,MO,Central,A,"hiring,storm",example.com,+15735550161;+15735550145
2026-10-05,Example Roofing Orlando,,,+17205550144,,Orlando,FL,Eastern,A,,example.org,
2026-10-05,Bad Row,,,,,,,,,,,
2026-10-05,Beta Roofing,Sam Beta,Owner,(918) 555-0174,,Tulsa,OK,Central,B,,,`;

(async () => {
  await db.ready();
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ok = (name) => console.log('  ✓', name);

  // login required (password is set)
  assert.strictEqual((await call('GET', '/api/contacts')).status, 401); ok('locked without login');
  assert.strictEqual((await call('POST', '/api/login', { password: 'nope' })).status, 401); ok('wrong password refused');
  const lg = await call('POST', '/api/login', { password: 'test-pass' });
  assert.strictEqual(lg.status, 200);
  cookie = lg.res.headers.get('set-cookie').split(';')[0]; ok('login sets a cookie');
  assert.strictEqual((await call('GET', '/api/contacts', null, { Cookie: '' , 'x-api-key': 'test-key' })).status, 200); ok('api key works');

  // import
  const im = await call('POST', '/api/import', { csv: CSV, source: 'leads' });
  assert.deepStrictEqual(im.json, { added: 3, skipped: 0, noPhone: 1, deletedBefore: 0 }); ok('import: 3 added, 1 without phone');
  const again = await call('POST', '/api/import', { csv: CSV, source: 'leads' });
  assert.strictEqual(again.json.skipped, 3); ok('import again skips known phones');
  const list = (await call('GET', '/api/contacts')).json;
  const derek = list.find((c) => c.name === 'Derek Sample');
  assert.strictEqual(derek.other_phones, '+15735550161'); assert.strictEqual(derek.timezone, 'Central'); ok('phones + timezone mapped');

  // today: tier A named first
  let today = (await call('GET', '/api/today')).json;
  assert.strictEqual(today.fresh[0].name, 'Derek Sample'); assert.strictEqual(today.fresh.length, 3); ok('today list order');

  // no answer → try 2 in 2 days
  let r = await call('POST', '/api/calls', { contact_id: derek.id, phone: derek.phone, outcome: 'No Answer', duration: 0, from_number: '+12125550100' });
  assert.strictEqual(r.json.contact.stage, 'Trying'); assert.strictEqual(r.json.contact.tries, 1);
  const days = Math.round((new Date(r.json.contact.next_at) - L.todayBounds().start) / 86400000);
  assert.strictEqual(days, 2); ok('no answer → Trying, next try in 2 days');
  today = (await call('GET', '/api/today')).json;
  assert.ok(!today.fresh.some((c) => c.id === derek.id) && today.dialedToday === 1); ok('called contact leaves today list');
  assert.ok(Array.isArray(today.freshAll) && !today.freshAll.includes(derek.id) && today.freshAll.length === today.freshLeft); ok('"Call new contacts" list = every never-called contact');

  // 2026-11-25: tags tidy up; a note that asks Claude waits until Claude Notes is written
  let tg = await call('PUT', `/api/contacts/${derek.id}`, { tags: ' press 1, Ask for Kyle,Press 1 ,, ', brief: 'Press 1, ask for Derek' });
  assert.strictEqual(tg.json.tags, 'Press 1, Ask for Kyle'); assert.strictEqual(tg.json.brief, 'Press 1, ask for Derek'); ok('tags trimmed, no repeats');
  const lastCall = (await call('GET', `/api/contacts/${derek.id}`)).json.calls[0];
  await call('PATCH', `/api/calls/${lastCall.id}`, { notes: 'Gatekeeper said she will pass it on. Claude, what next?' });
  let asks = (await call('GET', '/api/claude-asks')).json;
  assert.ok(asks.some((a) => a.contact_id === derek.id)); ok('note asking Claude shows up in /api/claude-asks');
  await call('PUT', `/api/contacts/${derek.id}`, { claude_notes: 'Call back Thursday 9am, ask for Derek by name.', claude_notes_at: new Date().toISOString() });
  asks = (await call('GET', '/api/claude-asks')).json;
  assert.ok(!asks.some((a) => a.contact_id === derek.id)); ok('answered once Claude Notes is written');
  await call('PUT', `/api/contacts/${derek.id}`, { tags: '', brief: '', claude_notes: '', claude_notes_at: null });

  // picked up: waits for "what happened", then owner + leak check
  const beta = list.find((c) => c.name === 'Sam Beta');
  r = await call('POST', '/api/calls', { contact_id: beta.id, phone: beta.phone, outcome: 'Connected', duration: 95 });
  assert.strictEqual(r.json.contact.stage, 'New'); ok('picked-up call waits for the outcome');
  const when = new Date(Date.now() + 3 * 86400000).toISOString();
  let p = await call('PATCH', `/api/calls/${r.json.call.id}`, { reached: 'owner', result: 'leak', when, notes: 'Booked Thu', addToNotes: true });
  assert.strictEqual(p.json.contact.stage, 'Leak Check'); assert.strictEqual(new Date(p.json.contact.leak_at).toISOString(), when);
  assert.ok(p.json.contact.notes.includes('Booked Thu')); ok('owner + Leak Check booked');
  // edit the same call again → not interested (rules re-run from before the call)
  p = await call('PATCH', `/api/calls/${r.json.call.id}`, { reached: 'owner', result: 'not_interested' });
  assert.strictEqual(p.json.contact.stage, 'Not interested'); assert.strictEqual(p.json.contact.next_at, null); ok('editing an outcome re-applies cleanly');

  // retries run out
  let c = { stage: 'Trying', tries: 3 };
  assert.strictEqual(L.afterCall(c, { outcome: 'No Answer', reached: 'none', result: 'none' }).stage, 'No response'); ok('4th no-answer → No response');
  assert.strictEqual(L.afterCall({ stage: 'Leak Check' }, { outcome: 'Connected', reached: 'owner', result: 'none' }).stage, 'Leak Check'); ok('never downgrades a booked contact');
  const ai = L.afterCall({ stage: 'New', tries: 0 }, { outcome: 'Connected', reached: 'ai', result: 'none' });
  assert.strictEqual(ai.stage, 'Trying'); assert.strictEqual(ai.tries, 1); assert.strictEqual(ai.next_kind, 'retry'); ok('AI receptionist → next try, like voicemail');

  // stats
  const st = (await call('GET', '/api/stats')).json;
  assert.strictEqual(st.today.dials, 2); assert.strictEqual(st.today.pickups, 1); assert.strictEqual(st.today.owner, 1); assert.strictEqual(st.today.leak, 0);
  assert.strictEqual(st.numbers[0].number, '+12125550100'); ok('scoreboard counts');

  // contact detail + manual add + duplicate
  const det = (await call('GET', `/api/contacts/${beta.id}`)).json;
  assert.strictEqual(det.calls.length, 1); ok('contact history');
  assert.strictEqual((await call('POST', '/api/contacts', { name: 'X', phone: '9185550174' })).status, 409); ok('duplicate phone refused');
  const nw = await call('POST', '/api/contacts', { name: 'New Guy', company: 'NG Roofing', phone: '214 555 0101', state: 'tx' });
  assert.strictEqual(nw.json.phone, '+12145550101'); assert.strictEqual(nw.json.timezone, 'Central'); ok('manual add normalises phone + zone');
  const li = await call('PUT', `/api/contacts/${nw.json.id}`, { linkedin: ' https://www.linkedin.com/in/new-guy ' });
  assert.strictEqual(li.json.linkedin, 'https://www.linkedin.com/in/new-guy'); ok('LinkedIn profile saves');
  const liIm = await call('POST', '/api/import', { rows: [{ company: 'Link Roofing', owner_name: 'Lee Link', phone: '214 555 0199', linkedin_url: 'linkedin.com/in/leelink' }], source: 'csv' });
  assert.strictEqual(liIm.json.added, 1);
  assert.strictEqual((await call('GET', '/api/contacts')).json.find((c) => c.company === 'Link Roofing').linkedin, 'linkedin.com/in/leelink'); ok('import reads a LinkedIn column');

  // deleted contacts stay deleted when the lead script pushes again; adding by hand brings them back
  const orl = (await call('GET', '/api/contacts')).json.find((c) => c.company === 'Example Roofing Orlando');
  assert.strictEqual((await call('DELETE', `/api/contacts/${orl.id}`)).status, 204);
  const re = await call('POST', '/api/import', { csv: CSV, source: 'leads' });
  assert.strictEqual(re.json.added, 0); assert.strictEqual(re.json.deletedBefore, 1); ok('deleted contact not re-added by import');
  assert.strictEqual((await call('POST', '/api/contacts', { company: 'Example Roofing Orlando', phone: '+17205550144' })).status, 201);
  ok('adding by hand brings a deleted number back');

  // roofing and solar stay on separate lists
  const sol = await call('POST', '/api/import', { rows: [{ company: 'Sunny Solar', owner_name: 'Ann Lee', phone: '(602) 555-0142', state: 'AZ', trade: 'solar' }], source: 'leads' });
  assert.strictEqual(sol.json.added, 1);
  const solList = (await call('GET', '/api/contacts?trade=solar')).json;
  const roofList = (await call('GET', '/api/contacts?trade=roofing')).json;
  assert.deepStrictEqual(solList.map((c) => c.company), ['Sunny Solar']);
  assert.ok(roofList.length && roofList.every((c) => c.trade === 'roofing'));
  assert.ok((await call('GET', '/api/today?trade=solar')).json.fresh.every((c) => c.trade === 'solar'));
  const csvSolar = await call('POST', '/api/import', { csv: 'company,phone\nBright Panels,6025550177\n', source: 'csv', trade: 'solar' });
  assert.strictEqual(csvSolar.json.added, 1);
  assert.strictEqual((await call('GET', '/api/contacts?trade=solar')).json.length, 2);
  const moved = (await call('PUT', `/api/contacts/${solList[0].id}`, { trade: 'roofing' })).json;
  assert.strictEqual(moved.trade, 'roofing');
  const coach = await call('POST', '/api/import', { csv: 'company,phone,trade\nPeak Coaching,6025550188,coaching\n', source: 'csv' });
  assert.strictEqual(coach.json.added, 1);
  assert.deepStrictEqual((await call('GET', '/api/contacts?trade=coaching')).json.map((c) => c.company), ['Peak Coaching']);
  assert.ok((await call('GET', '/api/contacts?trade=roofing')).json.every((c) => c.trade === 'roofing'));
  ok('roofing, solar and coaching lists kept apart (script rows, CSV, move between lists)');

  // recordings
  const audio = Buffer.alloc(5000, 7);
  const up = await fetch(base + '/api/recordings', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'audio/webm', 'X-Rec-Meta': JSON.stringify({ contact_id: beta.id, duration: 12 }) }, body: audio });
  const rec = await up.json();
  const got = await fetch(base + `/api/recordings/${rec.id}/audio`, { headers: { Cookie: cookie, Range: 'bytes=0-99' } });
  assert.strictEqual(got.status, 206); assert.strictEqual((await got.arrayBuffer()).byteLength, 100); ok('recording saved + range playback');

  // ── incoming calls (SignalWire is faked: ring address from env, voicemail file from a local server)
  const inbound = require('../src/inbound');
  assert.strictEqual((await call('POST', '/sw/inbound', { call: { from: '+15125550199' } })).status, 403); ok('webhook refuses requests without the key');
  const hookUrl = (p, q = '') => `/sw/${p}?k=${inbound.key()}${q}`;
  const swml = (await call('POST', hookUrl('inbound'), { call: { from: 'sip:+15125550199@sip.signalwire.com', to: '+12125550100' } })).json;
  const connect = swml.sections.main[0].connect;
  assert.strictEqual(connect.to, '/private/test?channel=audio'); assert.strictEqual(connect.timeout, 20);
  const vm = connect.result.case.failed;
  assert.ok(vm.some((st) => st.record && st.record.status_url.includes('/sw/voicemail')) && vm.some((st) => st.play)); ok('incoming call: ring the app, then voicemail');
  let stranger = (await call('GET', '/api/contacts')).json.find((c) => c.phone === '+15125550199');
  assert.ok(stranger && stranger.source === 'inbound'); ok('unknown caller becomes a contact');
  const inCall = (await call('GET', '/api/calls')).json.find((c) => c.direction === 'inbound');
  await call('POST', hookUrl('missed', `&call=${inCall.id}`), {});
  stranger = (await call('GET', `/api/contacts/${stranger.id}`)).json;
  assert.strictEqual(stranger.next_kind, 'callback'); assert.strictEqual(stranger.next_note, 'They called you'); ok('missed call → "they called you" on Today');
  const http = require('http');
  const fileSrv = http.createServer((_q, r) => { r.writeHead(200, { 'Content-Type': 'audio/mpeg' }); r.end(Buffer.alloc(6000, 3)); }).listen(0);
  const fileUrl = `http://127.0.0.1:${fileSrv.address().port}/vm.mp3`;
  await call('POST', hookUrl('voicemail', `&call=${inCall.id}`), { event_type: 'calling.call.record', params: { state: 'finished', url: fileUrl, duration: 14 } });
  await call('POST', hookUrl('voicemail', `&call=${inCall.id}`), { params: { state: 'finished', url: fileUrl, duration: 14 } }); // repeated callback
  stranger = (await call('GET', `/api/contacts/${stranger.id}`)).json;
  assert.strictEqual(stranger.recordings.length, 1); assert.strictEqual(stranger.calls[0].outcome, 'Voicemail'); ok('voicemail saved once on the contact');
  fileSrv.close();
  // a second call that the app answers merges into the webhook's row
  await call('POST', hookUrl('inbound'), { call: { from: '+15125550199' } });
  const before = (await call('GET', '/api/calls')).json.length;
  const ans = await call('POST', '/api/calls', { phone: '+15125550199', direction: 'inbound', outcome: 'Connected', duration: 33 });
  assert.strictEqual((await call('GET', '/api/calls')).json.length, before); assert.strictEqual(ans.json.call.duration, 33); ok('answered incoming call updates the ringing row');
  // incoming text: logged on the contact as an inbound "Text", "they texted you" on Today, not mistaken for a ringing call
  const sms = await call('POST', hookUrl('sms'), { From: '+15125550177', To: '+12125550100', Body: 'Hi, got your request — when works?', MessageSid: 'SM1' });
  assert.ok(sms.status === 200);
  const texter = (await call('GET', '/api/contacts')).json.find((c) => c.phone === '+15125550177');
  const texterFull = (await call('GET', `/api/contacts/${texter.id}`)).json;
  assert.strictEqual(texterFull.next_note, 'They texted you');
  assert.strictEqual(texterFull.calls[0].outcome, 'Text'); assert.strictEqual(texterFull.calls[0].notes, 'Hi, got your request — when works?'); ok('incoming text logged on the contact');
  const ans2 = await call('POST', '/api/calls', { phone: '+15125550177', direction: 'inbound', outcome: 'Connected', duration: 9 });
  assert.strictEqual(ans2.status, 201); assert.notStrictEqual(ans2.json.call.outcome, 'Text');
  assert.strictEqual((await call('GET', `/api/contacts/${texter.id}`)).json.calls.filter((c) => c.outcome === 'Text').length, 1); ok('a text is never merged into an answered call');
  const ring = (await call('GET', '/api/push/key')).json;
  assert.ok(ring.key && ring.key.length > 60); ok('notification key ready');
  assert.strictEqual((await call('GET', hookUrl('tick'))).json.ok, true); ok('reminder tick runs');

  // call windows: owners are reachable before 9 and after 5 their time, reception 9-5
  const mon = (utc) => new Date('2026-11-02T' + utc + ':00Z'); // a Monday
  assert.strictEqual(L.callWindow({ timezone: 'Eastern' }, mon('12:30')).window, 'owner'); // 7:30am ET
  assert.strictEqual(L.callWindow({ timezone: 'Eastern' }, mon('15:30')).window, 'office'); // 10:30am ET
  assert.strictEqual(L.callWindow({ timezone: 'Pacific' }, mon('15:30')).window, 'owner'); // 7:30am PT
  assert.strictEqual(L.callWindow({ state: 'TX' }, mon('04:00')).window, 'closed'); // from the state when no zone
  assert.strictEqual(L.callWindow({ timezone: 'Eastern' }, new Date('2026-11-08T14:00:00Z')).window, 'closed'); // Sunday
  assert.strictEqual(L.callWindow({}, mon('12:30')).window, ''); ok('call windows follow their local time');
  const mk = (id, timezone) => ({ id, stage: 'New', tier: 'A', name: 'N' + id, timezone, last_called_at: null, next_at: null });
  const wlist = L.todayList([mk(1, 'Eastern'), mk(2, 'Pacific'), mk(3, 'Mountain')], 0, 10, mon('15:30'));
  assert.deepStrictEqual(wlist.fresh.map((c) => c.id), [3, 2, 1]); // owner-hours zones first, Eastern (office) last
  assert.strictEqual(wlist.fresh[0].call_window, 'owner'); ok('new prospects in owner hours come first');

  // 2026-11-16: a closed prospect who rings back is on Today again; a client who texts shows too, stage kept
  const quiet = (await call('GET', '/api/contacts')).json.find((x) => x.name === 'New Guy');
  await call('PUT', `/api/contacts/${quiet.id}`, { stage: 'No response', tries: 4, next_at: null, next_kind: '' });
  assert.ok(!(await call('GET', '/api/today')).json.due.some((x) => x.id === quiet.id));
  await call('POST', hookUrl('inbound'), { call: { from: quiet.phone } });
  const ringBack = (await call('GET', '/api/calls')).json.find((x) => x.direction === 'inbound' && x.contact_id === quiet.id);
  await call('POST', hookUrl('missed', `&call=${ringBack.id}`), {});
  let back = (await call('GET', '/api/today')).json.due.find((x) => x.id === quiet.id);
  assert.ok(back); assert.strictEqual(back.stage, 'Trying'); assert.strictEqual(back.tries, 0); assert.strictEqual(back.next_note, 'They called you');
  ok('closed prospect who calls back → on Today, reopened');
  const won = (await call('GET', '/api/contacts')).json.find((x) => x.company === 'Link Roofing');
  await call('PUT', `/api/contacts/${won.id}`, { stage: 'Client' });
  await call('POST', hookUrl('sms'), { From: won.phone, To: '+12125550100', Body: 'Call me', MessageSid: 'SM2' });
  back = (await call('GET', '/api/today')).json.due.find((x) => x.id === won.id);
  assert.ok(back); assert.strictEqual(back.stage, 'Client');
  const tried = L.afterCall(back, { outcome: 'No Answer', reached: 'none', result: 'none' });
  assert.strictEqual(tried.next_at, null); assert.strictEqual(tried.stage, undefined); ok('client who texts → on Today, still a client');

  // 2026-11-16: on a host, no DATABASE_URL must stop the app instead of using a disk that gets wiped
  assert.strictEqual(db.hosted({ RENDER: 'true' }), true); assert.strictEqual(db.hosted({}), false);
  assert.strictEqual(db.hosted({ RENDER: 'true', ALLOW_LOCAL_DB: '1' }), false); ok('hosted copy refuses the throwaway database');

  // 2026-11-17: History tab: every call ever, a window of days at a time, plus search
  const oldAt = new Date(Date.now() - 40 * 86400000).toISOString();
  await db.q("INSERT INTO calls (contact_id, phone, direction, outcome, duration, notes, started_at) VALUES ($1, $2, 'outbound', 'Connected', 61, 'old talk about gutters', $3)", [derek.id, derek.phone, oldAt]);
  const nowTo = new Date(Date.now() + 86400000).toISOString();
  const win = (await call('GET', `/api/history?from=${encodeURIComponent(new Date(Date.now() - 14 * 86400000).toISOString())}&to=${encodeURIComponent(nowTo)}`)).json;
  assert.ok(win.calls.length > 0 && !win.calls.some((c) => c.notes === 'old talk about gutters'));
  assert.strictEqual(new Date(win.olderAt).toISOString(), oldAt); assert.strictEqual(new Date(win.firstAt).toISOString(), oldAt);
  assert.strictEqual(win.total, (await db.one('SELECT COUNT(*)::int AS n FROM calls')).n); ok('history: a window holds only its days and points at the next older call');
  const back40 = (await call('GET', `/api/history?from=${encodeURIComponent(new Date(Date.now() - 45 * 86400000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() - 30 * 86400000).toISOString())}`)).json;
  assert.strictEqual(back40.calls.length, 1); assert.strictEqual(back40.olderAt, null); ok('history: older window loads, nothing past the first call');
  const byNote = (await call('GET', '/api/history?q=GUTTERS')).json;
  assert.strictEqual(byNote.calls.length, 1); assert.strictEqual(byNote.search, true);
  const byNum = (await call('GET', `/api/history?q=${encodeURIComponent(derek.phone.slice(-4))}`)).json;
  assert.ok(byNum.calls.length >= 2 && byNum.calls.every((c) => c.phone.endsWith(derek.phone.slice(-4))));
  assert.strictEqual((await call('GET', '/api/history?q=100%25')).json.calls.length, 0); ok('history: search by notes and number, % is not a wildcard');

  // 2026-11-17: new "who picked up" answers
  const fresh = { stage: 'New', tries: 0 };
  const dc = L.afterCall(fresh, { outcome: 'Connected', reached: 'disconnected', result: 'none' });
  assert.strictEqual(dc.stage, 'Do not call'); assert.ok(/disconnected/i.test(dc.next_note));
  for (const r of ['menu', 'badline', 'hungup']) {
    const x = L.afterCall(fresh, { outcome: 'Connected', reached: r, result: 'none' });
    assert.notStrictEqual(x.stage, 'Do not call'); assert.ok(x.next_at, `${r} sets a next try`);
  }
  const menuCall = await call('POST', '/api/calls', { contact_id: derek.id, phone: derek.phone, outcome: 'Connected', duration: 9, reached: 'menu' });
  assert.strictEqual(menuCall.json.call.reached, 'menu'); ok('new answers: phone menu / bad line / hung up retry, disconnected closes');

  // 2026-11-27: "Didn't pick up" on a line-reported pickup → saved as No Answer + next try
  const rangOut = await call('POST', '/api/calls', { contact_id: derek.id, phone: derek.phone, outcome: 'Connected', duration: 39 });
  const na = await call('PATCH', `/api/calls/${rangOut.json.call.id}`, { reached: 'noanswer', result: 'none' });
  assert.strictEqual(na.json.call.outcome, 'No Answer'); assert.strictEqual(na.json.call.reached, 'noanswer');
  const naPost = await call('POST', '/api/calls', { contact_id: derek.id, phone: derek.phone, outcome: 'Connected', duration: 20, reached: 'noanswer', result: 'none' });
  assert.strictEqual(naPost.json.call.outcome, 'No Answer');
  assert.ok(L.afterCall(fresh, { outcome: 'No Answer', reached: 'noanswer', result: 'none' }).next_at); ok("didn't pick up: saved as No Answer, next try set");

  // 2026-11-20: today's plan shows on Today, marks who's been called, ignores other days
  const all = (await call('GET', '/api/contacts')).json;
  const planDay = L.dayKey(new Date());
  const planBody = { date: planDay, trade: 'roofing', start: '19:30', end: '00:00',
    blocks: [{ key: '19', start: '19:30', end: '20:00', label: '7:30 pm–8 pm', what: '2 Eastern owners' }],
    items: [{ id: derek.id, block: '19', at: '19:30', why: 'Owner hours' }, { id: all.find((c) => c.id !== derek.id).id, block: '19', at: '19:34', why: 'Office hours' }, { id: 999999, block: '19', at: '19:38' }] };
  assert.strictEqual((await call('PUT', '/api/plan', planBody)).json.items, 3);
  const tp = (await call('GET', '/api/today?trade=roofing')).json.plan;
  assert.ok(tp && tp.items.length === 2, 'unknown contact ids are dropped');
  assert.strictEqual(tp.items.find((it) => it.id === derek.id).called, true, 'derek was called today');
  await call('PUT', '/api/plan', { ...planBody, date: '2001-01-01' });
  assert.strictEqual((await call('GET', '/api/today?trade=roofing')).json.plan, undefined, 'old plan not shown');
  assert.strictEqual((await call('PUT', '/api/plan', { items: [] })).status, 400); ok('today plan: saved, called marked, other days hidden');

  // settings
  const s = (await call('PUT', '/api/settings', { callerIds: '+12125550100, +12145550199', dailyTarget: 40 })).json;
  assert.deepStrictEqual(s.callerIds, ['+12125550100', '+12145550199']); assert.strictEqual(s.dailyTarget, 40); ok('settings saved');

  server.close();
  console.log('\nAll tests passed.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
