# Test Report & Verification Matrix

Automated verification is executed via **Vitest** (`npm test`) across two suites:
- `tests/ringly.p0.test.ts` — 21 P0/P1 calling, compliance, webhook, snapshot, and privacy tests.
- `tests/strict-postgres.test.ts` — 7 strict Neon PostgreSQL readiness tests (migration `0004` safety, `BYTEA` audio lifecycle/cleanup, fail-fast env validation, `503`/`409`/`404` DB outage mapping, `/api/health` & `/api/health/ready` outage responses, and PWA `NetworkOnly` service-worker rules).

> **Transparency Note:** Unit tests use an isolated test-only in-memory store double located strictly at `tests/inMemoryStore.ts` (never imported by `server/` or `src/`) because no live Neon PostgreSQL instance or live carrier credentials are connected in this build environment. Live Neon migration/outage checks must also be run against your own Neon branch prior to production cutover.

---

## Latest Automated Run

- **Command:** `npm test` (`vitest run`)
- **Result:** **28 / 28 passed** (2 test files: `tests/ringly.p0.test.ts` 21/21, `tests/strict-postgres.test.ts` 7/7)
- **Schema Check:** `npx prisma validate` — **Valid** (Prisma `7.10.1`)
- **Migration Diff:** `0001`–`0004` combined vs `prisma/schema` — **0 missing tables, 0 missing columns, 0 type diffs, 0 destructive SQL statements in `0004`**
- **Type Check:** `npm run lint` (`tsc --noEmit`) — **Passed (0 errors)**
- **Production Build:** `npm run build` — **Succeeded**

## P0 Acceptance Tests (`tests/ringly.p0.test.ts`)

| # | Test Scenario | Verified By | Status |
|---|---|---|---|
| 1 | Tampered request (changing destination or caller ID after authorization) | `tests/ringly.p0.test.ts` | Passed |
| 2 | Direct SDK dial bypassing Ringly backend | Scoped token carries `pstnDirectDialAllowed: false` | Passed |
| 3 | Suppressed number blocked with zero provider call | `tests/ringly.p0.test.ts` | Passed |
| 4 | Two users call same destination concurrently (different caller IDs) | `Promise.allSettled` race test → exactly 1 succeeds | Passed |
| 5 | Two users request same caller ID concurrently | `Promise.allSettled` race test → exactly 1 succeeds | Passed |
| 6 | Duplicate webhooks (no duplicate records or overwritten terminal state) | All 5 signature algorithms verified | Passed |
| 7 | Expired reservation rejected with no provider contact | `tests/ringly.p0.test.ts` | Passed |
| 8 | Lost provider response holds `uncertain` reservation (not auto-released) | `tests/ringly.p0.test.ts` + expiry job check | Passed |
| 9 | Concurrent spending cap holds cannot overshoot daily cap | `Promise.allSettled` spend race test | Passed |
| 10 | Provider geo restriction blocks call | `tests/ringly.p0.test.ts` (`+971` UAE rejected) | Passed |
| 11 | Recording consent refusal prevents recording start | `tests/ringly.p0.test.ts` | Passed |
| 12 | CSV import never removes or overrides suppression entries | `tests/ringly.p0.test.ts` | Passed |

## Strict Neon PostgreSQL & PWA Readiness Tests (`tests/strict-postgres.test.ts`)

| Test Scenario | Status |
|---|---|
| Migration `0004` contains zero destructive SQL and all `NOT NULL` column additions include `DEFAULT` | Passed |
| Audio segment upload, signed grant retrieval (exact bytes & MIME), unauthorized read denial (`404`) | Passed |
| Missing real `BYTEA` audio segment throws `404 RECORDING_SEGMENT_MISSING` instead of masking loss | Passed |
| Compensating cleanup removes newly uploaded `BYTEA` segment if metadata transaction fails | Passed |
| Fail-fast startup rejects missing/invalid `DATABASE_URL` and missing/short prod/staging secrets | Passed |
| `errorHandler` maps `P1001`, `P1002`, `P1017`, `ECONNREFUSED`, `PrismaClientInitializationError`, and dropped connections to `503 DATABASE_UNAVAILABLE`; `P2002`/`P2003` → `409`; `P2025` → `404` | Passed |
| `GET /api/health` and `GET /api/health/ready` return HTTP `503` when PostgreSQL is unavailable | Passed |
| `PgRinglyStore.withTransaction` and `requireAuth` fail loudly when PostgreSQL is unavailable | Passed |
| Workbox SW config enforces `cleanupOutdatedCaches: true`, ignores `**/*.zip`, and routes `/api/`, `/socket.io/`, and `.zip` as `NetworkOnly` (with `devOptions.enabled: false`) | Passed |

## P1, Privacy, Snapshot & Security Tests (`tests/ringly.p0.test.ts`)

| Test Scenario | Status |
|---|---|
| Incoming callback routes to most recent outbound rep without blocking active outbound reservation | Passed |
| Deactivation during active call blocks new calls, bumps `sessionVersion`, holds reservation until verified | Passed |
| Emergency calling (`911`, `112`, `999`) and premium-rate (`+1900`, `+971900`) strictly blocked | Passed |
| CSV formula neutralization (`=CMD`, `  +SUM`, `@HYPERLINK`, `\t=1+1`) | Passed |
| Webhook cryptographic signatures verified for **SignalWire**, **Twilio**, **Telnyx (Ed25519)**, **Plivo (V3 nonce)**, and **Vonage (JWT)** | Passed |
| Synthesized PCM WAV recording stream header (`RIFF`/`WAVE`, 16-bit mono 8kHz) | Passed |
| Independent per-user `CallScript` ownership (`ownerUserId`) with zero Admin-to-rep sync | Passed |
| Renaming or archiving a category preserves historical call & contact snapshots | Passed |
| Saved recording segments persist independently of outcome logging | Passed |
| Reminders are strictly private per user and due-reminder job notifies only the owner | Passed |
| Single-company workspace exposes `companyProfile` defaults | Passed |

## Must Be Verified Against Live Neon Before Production Cutover
- Run `npx prisma migrate deploy` against a **Neon branch clone** first (confirm `0004` applies cleanly with existing row counts preserved).
- Execute live recording upload/stream/playback against Neon `RecordingAudioSegment` (`BYTEA`).
- Temporarily use an invalid/paused Neon endpoint to confirm live HTTP `503 DATABASE_UNAVAILABLE` responses and zero false-success writes.
- Real PSTN outbound & inbound calls across live SignalWire, Twilio, Telnyx, Plivo, and Vonage accounts.
- Independent third-party security audit & country-specific legal approval.
