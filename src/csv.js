'use strict';

/**
 * Tiny dependency-free CSV → contact-rows helper.
 *
 *   parseCSV(text)          → string[][]  (handles quotes, escaped quotes, CRLF, BOM)
 *   mapContacts(rows)       → { contacts:[{name,phone,status,notes}], errors:[{line,reason,raw}] }
 *   normalizePhone(str)     → best-effort E.164 (US-default for bare 10/11-digit numbers)
 */

function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const rows = [];
  let field = '';
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\r') {
      // ignore — handled by \n
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }

  // drop fully-empty lines
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

function normalizePhone(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  const hasPlus = s.trimStart().startsWith('+');
  let digits = s.replace(/[^\d]/g, '');
  if (hasPlus) return '+' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
  if (digits.length === 10) return '+1' + digits;      // US default (staffing niche)
  if (digits.length > 0) return '+' + digits;
  return '';
}

const ALIASES = {
  name:    ['name', 'full name', 'fullname', 'contact', 'contact name', 'contactname', 'lead', 'lead name', 'person', 'prospect'],
  first:   ['first name', 'firstname', 'first', 'given name', 'fname'],
  last:    ['last name', 'lastname', 'last', 'surname', 'family name', 'lname'],
  company: ['company', 'organization', 'organisation', 'account', 'account name', 'company name', 'org', 'employer', 'business'],
  phone:   ['phone', 'phone number', 'phonenumber', 'mobile', 'mobile phone', 'mobile number', 'cell', 'cell phone',
            'telephone', 'tel', 'number', 'direct', 'direct dial', 'direct phone', 'direct line', 'work phone',
            'work direct phone', 'company phone', 'primary phone', 'sanitized phone', 'verified phone', 'best phone'],
  status:  ['status', 'stage', 'disposition', 'lead status'],
  notes:   ['notes', 'note', 'comment', 'comments', 'description', 'title', 'headline'],
};

const VALID_STATUS = new Set(['New', 'Follow-up', 'Connected', 'Not Interested', 'Do Not Call', 'Won']);

function buildHeaderIndex(header) {
  const norm = header.map((h) => String(h).trim().toLowerCase());
  const idx = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    for (const n of names) {
      const at = norm.indexOf(n);
      if (at !== -1) { idx[key] = at; break; }
    }
  }
  return idx;
}

function mapContacts(rows) {
  const contacts = [];
  const errors = [];
  if (!rows.length) return { contacts, errors: [{ line: 0, reason: 'empty file', raw: '' }] };

  const header = rows[0];
  const idx = buildHeaderIndex(header);

  if (idx.phone === undefined) {
    return { contacts, errors: [{ line: 1, reason: `no recognizable phone column in header: ${header.join(', ')}`, raw: header.join(',') }] };
  }

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const get = (k) => (idx[k] !== undefined ? String(cells[idx[k]] ?? '').trim() : '');

    let name = get('name');
    if (!name) {
      const fn = [get('first'), get('last')].filter(Boolean).join(' ').trim();
      name = fn || get('company');
    }
    const phone = normalizePhone(get('phone'));
    let status = get('status');
    status = VALID_STATUS.has(status) ? status : 'New';
    const notes = get('notes');

    if (!phone) {
      errors.push({ line: r + 1, reason: 'missing/invalid phone', raw: cells.join(',') });
      continue;
    }
    if (!name) name = phone; // last resort so the row is still usable

    contacts.push({ name, phone, status, notes });
  }

  return { contacts, errors };
}

module.exports = { parseCSV, mapContacts, normalizePhone };
