'use strict';

/**
 * Database — Postgres everywhere, so the same SQL runs on the laptop and when hosted.
 *
 *   DATABASE_URL set   → real Postgres (e.g. a free Neon database) via `pg`
 *   DATABASE_URL unset → PGlite: Postgres compiled to WASM, stored in data/pg/ (no server to run)
 *   PGLITE_DIR=memory:// → throwaway in-memory database (tests)
 *
 *   await db.ready()                 create tables (safe to re-run)
 *   await db.q(sql, params)          → rows          ($1, $2 … placeholders)
 *   await db.one(sql, params)        → first row or null
 */

const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', 'data');

let _query = null;
let _exec = null;
let _ready = null;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS contacts (
    id             SERIAL PRIMARY KEY,
    company        TEXT NOT NULL DEFAULT '',
    name           TEXT NOT NULL DEFAULT '',
    title          TEXT NOT NULL DEFAULT '',
    phone          TEXT NOT NULL DEFAULT '',
    phone_key      TEXT NOT NULL DEFAULT '',
    other_phones   TEXT NOT NULL DEFAULT '',
    email          TEXT NOT NULL DEFAULT '',
    website        TEXT NOT NULL DEFAULT '',
    city           TEXT NOT NULL DEFAULT '',
    state          TEXT NOT NULL DEFAULT '',
    timezone       TEXT NOT NULL DEFAULT '',
    tier           TEXT NOT NULL DEFAULT '',
    signals        TEXT NOT NULL DEFAULT '',
    source         TEXT NOT NULL DEFAULT 'manual',
    stage          TEXT NOT NULL DEFAULT 'New',
    next_at        TIMESTAMPTZ,
    next_kind      TEXT NOT NULL DEFAULT '',
    next_note      TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    leak_at        TIMESTAMPTZ,
    leak_done      BOOLEAN NOT NULL DEFAULT FALSE,
    review_at      TIMESTAMPTZ,
    review_held    BOOLEAN NOT NULL DEFAULT FALSE,
    tries          INTEGER NOT NULL DEFAULT 0,
    last_called_at TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  -- roofing or solar: the app shows one at a time so the two lists never mix
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS trade TEXT NOT NULL DEFAULT 'roofing';
  CREATE INDEX IF NOT EXISTS idx_contacts_trade ON contacts(trade);
  -- owner's LinkedIn profile URL (blank → the app links a LinkedIn search for name + company)
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS linkedin TEXT NOT NULL DEFAULT '';
  -- 2026-11-25: "Before you dial" box, tags (comma-separated), and Claude's next-step advice
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS brief TEXT NOT NULL DEFAULT '';
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS tags TEXT NOT NULL DEFAULT '';
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS claude_notes TEXT NOT NULL DEFAULT '';
  ALTER TABLE contacts ADD COLUMN IF NOT EXISTS claude_notes_at TIMESTAMPTZ;
  CREATE INDEX IF NOT EXISTS idx_contacts_phone_key ON contacts(phone_key);
  CREATE INDEX IF NOT EXISTS idx_contacts_stage ON contacts(stage);
  CREATE INDEX IF NOT EXISTS idx_contacts_next ON contacts(next_at);

  CREATE TABLE IF NOT EXISTS calls (
    id          SERIAL PRIMARY KEY,
    contact_id  INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
    phone       TEXT NOT NULL,
    from_number TEXT NOT NULL DEFAULT '',
    direction   TEXT NOT NULL DEFAULT 'outbound',
    outcome     TEXT NOT NULL DEFAULT 'No Answer',
    reached     TEXT NOT NULL DEFAULT '',
    result      TEXT NOT NULL DEFAULT '',
    duration    INTEGER NOT NULL DEFAULT 0,
    notes       TEXT NOT NULL DEFAULT '',
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    prev        TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_calls_contact ON calls(contact_id);
  CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(started_at);

  CREATE TABLE IF NOT EXISTS recordings (
    id          SERIAL PRIMARY KEY,
    call_id     INTEGER REFERENCES calls(id) ON DELETE SET NULL,
    contact_id  INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
    phone       TEXT NOT NULL DEFAULT '',
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    duration    INTEGER NOT NULL DEFAULT 0,
    mime        TEXT NOT NULL DEFAULT 'audio/webm',
    bytes       INTEGER NOT NULL DEFAULT 0,
    consent     TEXT NOT NULL DEFAULT '',
    audio       BYTEA
  );
  CREATE INDEX IF NOT EXISTS idx_recordings_call ON recordings(call_id);
  CREATE INDEX IF NOT EXISTS idx_recordings_contact ON recordings(contact_id);

  -- numbers of contacts you deleted, so a later import (e.g. a daily lead push) never brings them back
  CREATE TABLE IF NOT EXISTS removed (
    phone_key  TEXT PRIMARY KEY,
    removed_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- phones/laptops that turned notifications on (Web Push)
  CREATE TABLE IF NOT EXISTS push_subs (
    endpoint   TEXT PRIMARY KEY,
    keys       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- reminders already sent, so each one goes out once
  CREATE TABLE IF NOT EXISTS notified (
    key     TEXT PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );
`;

/** running on Render (it sets RENDER=true) or any host that says so with HOSTED=1 */
function hosted(env = process.env) {
  return Boolean(env.RENDER || env.HOSTED) && !env.ALLOW_LOCAL_DB;
}

async function connect() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30000 });
    pool.on('error', (e) => console.error('[db] idle client error', e.message));
    _query = async (sql, params) => (await pool.query(sql, params)).rows;
    _exec = async (sql) => { await pool.query(sql); };
    console.error('[db] Postgres (DATABASE_URL)');
  } else {
    // 2026-11-16: a host's disk is wiped on every sleep/redeploy, so the built-in database would
    // quietly lose every contact there (it did once). On a host, no DATABASE_URL = don't start.
    if (hosted()) {
      throw new Error('DATABASE_URL is not set. On a host the built-in database is erased on every restart, so the app will not start without it. Add DATABASE_URL (Neon connection string) in the host\'s environment settings.');
    }
    const { PGlite } = await import('@electric-sql/pglite');
    let dir = process.env.PGLITE_DIR || path.join(DATA_DIR, 'pg');
    if (!dir.startsWith('memory://')) fs.mkdirSync(dir, { recursive: true });
    const pg = new PGlite(dir);
    await pg.waitReady;
    _query = async (sql, params) => (await pg.query(sql, params)).rows;
    _exec = async (sql) => { await pg.exec(sql); };
    console.error(`[db] PGlite (${dir})`);
  }
  await _exec(SCHEMA);
}

function ready() {
  if (!_ready) _ready = connect();
  return _ready;
}

async function q(sql, params = []) {
  await ready();
  return _query(sql, params);
}

async function one(sql, params = []) {
  const rows = await q(sql, params);
  return rows[0] || null;
}

async function getSetting(key, fallback = '') {
  const row = await one('SELECT value FROM settings WHERE key = $1', [key]);
  return row ? row.value : fallback;
}

async function setSetting(key, value) {
  await q(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, String(value)]
  );
}

module.exports = { ready, q, one, getSetting, setSetting, hosted, DATA_DIR };
