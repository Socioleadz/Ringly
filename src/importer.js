'use strict';

/**
 * Turns spreadsheet rows (CSV text, or JSON objects from your own scripts) into contact fields.
 * Understands these columns (company, owner_name, owner_title, phone, mobile, other_phones,
 * city, state, timezone, tier, signals, website …) plus the usual Apollo/CRM header names.
 */

const { parseCSV, normalizePhone } = require('./csv');
const { zoneName, phoneKey } = require('./logic');

const ALIASES = {
  company: ['company', 'company name', 'organization', 'organisation', 'account', 'account name', 'business', 'firm'],
  name: ['owner_name', 'name', 'full name', 'contact', 'contact name', 'owner', 'owner name', 'person', 'lead name'],
  first: ['first name', 'firstname', 'first'],
  last: ['last name', 'lastname', 'last', 'surname'],
  title: ['owner_title', 'title', 'job title', 'role', 'position'],
  phone: ['phone', 'phone number', 'direct', 'direct dial', 'direct phone', 'work phone', 'company phone', 'best phone', 'maps_phone', 'telephone', 'tel', 'number'],
  mobile: ['mobile', 'mobile phone', 'cell', 'cell phone'],
  other: ['other_phones', 'other phones', 'alt phone', 'phone 2'],
  email: ['email', 'email address', 'work email'],
  website: ['website', 'domain', 'url', 'site'],
  linkedin: ['linkedin', 'linkedin_url', 'linkedin url', 'person linkedin url', 'linkedin profile'],
  city: ['city', 'town'],
  state: ['state', 'region', 'province'],
  timezone: ['timezone', 'time zone', 'tz'],
  tier: ['tier', 'grade'],
  signals: ['signals', 'tags'],
  notes: ['notes', 'note', 'comments', 'description'],
  trade: ['trade', 'industry', 'niche', 'vertical'],
};

const TRADES = ['roofing', 'solar', 'coaching'];
/** solar → 'solar', coach/consult → 'coaching', any other value → 'roofing'; blank → fallback */
function tradeOf(v, fallback = 'roofing') {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return TRADES.includes(fallback) ? fallback : 'roofing';
  if (/solar/.test(s)) return 'solar';
  if (/coach|consult/.test(s)) return 'coaching';
  return 'roofing';
}

function pick(obj, key) {
  for (const n of ALIASES[key]) {
    const v = obj[n];
    if (v !== undefined && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

/** one row (object with lower-cased header keys) → contact fields, or null if it has no phone */
function toContact(raw, source, trade) {
  const r = {};
  for (const [k, v] of Object.entries(raw || {})) r[String(k).trim().toLowerCase()] = v;
  const phones = [pick(r, 'phone'), pick(r, 'mobile'), ...pick(r, 'other').split(/[;,|]/)]
    .map(normalizePhone).filter((p) => p && phoneKey(p).length === 10);
  const uniq = [...new Map(phones.map((p) => [phoneKey(p), p])).values()];
  if (!uniq.length) return null;
  const name = pick(r, 'name') || [pick(r, 'first'), pick(r, 'last')].filter(Boolean).join(' ');
  const state = pick(r, 'state').toUpperCase().slice(0, 2);
  return {
    company: pick(r, 'company'),
    name,
    title: pick(r, 'title'),
    phone: uniq[0],
    other_phones: uniq.slice(1).join(', '),
    email: pick(r, 'email'),
    website: pick(r, 'website'),
    linkedin: pick(r, 'linkedin'),
    city: pick(r, 'city'),
    state,
    timezone: zoneName(pick(r, 'timezone'), state),
    tier: pick(r, 'tier').toUpperCase().slice(0, 1),
    signals: pick(r, 'signals'),
    notes: pick(r, 'notes'),
    trade: tradeOf(pick(r, 'trade'), trade),
    source,
  };
}

function rowsFromCsv(text) {
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const head = rows[0].map((h) => String(h).trim().toLowerCase());
  return rows.slice(1).map((cells) => Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])));
}

module.exports = { toContact, rowsFromCsv, tradeOf, TRADES };
