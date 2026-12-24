# Test Report & Verification Matrix

Automated verification is executed via **Vitest** (`npm test`) across two suites:
- `tests/ringly.p0.test.ts` — 24 P0/P1 live-calling, compliance, webhook signature, global caller ID, XML/NCCO Answer, snapshot, and privacy tests (with `axios` HTTP transport mocked where live carrier APIs are exercised).
- `tests/strict-postgres.test.ts` — 7 strict Neon PostgreSQL readiness tests (migration `0004` safety, `BYTEA` audio lifecycle/cleanup, fail-fast env validation, `503`/`409`/`404` DB outage mapping, `/api/health` & `/api/health/ready` outage responses, and PWA `NetworkOnly` service-worker rules).

> **Transparency Note:** Unit tests use an isolated test-only in-memory store double located strictly at `tests/inMemoryStore.ts` (never imported by `server/` or `src/`) and mocked `axios` responses because no live Neon PostgreSQL instance or live carrier credentials are connected in this build environment. Live Neon migration/outage checks and real PSTN carrier tests must be run with your own credentials prior to production cutover.

---

## Latest Automated Run (Phase 2 — Live-Only Providers & `axios`)

- **Prisma Validation & Client:** `npx prisma validate` & `npx prisma generate` — **Valid** (Prisma `7.10.1`)
- **Command:** `npm test` (`vitest run`)
- **Result:** **31 / 31 passed** (2 test files: `tests/ringly.p0.test.ts` 24/24, `tests/strict-postgres.test.ts` 7/7)
- **Type Check:** `npm run lint` (`tsc --noEmit`) — **Passed (0 errors)**
- **Production Build:** `npm run build` — **Succeeded**
- **Legacy Audit (`grep`):** Zero matches for `sandbox`, `simulateIncoming`, `simulateLostProviderResponse`, `synthesizeCallRecording`, or raw `fetch(` across `server/`, `src/`, and `tests/`.

## P0 Acceptance Tests (`tests/ringly.p0.test.ts`)

| # | Test Scenario | Verified By | Status |
|---|---|---|---|
| 1 | Tampered request (changing destination or caller ID after authorization) | `tests/ringly.p0.test.ts` | Passed |
| 2 | Browser token fails closed without credentials & issues real Twilio `VoiceGrant` JWT with credentials | `tests/ringly.p0.test.ts` | Passed |
| 2b | Vonage RS256 JWT signing & verification with generated 2048-bit RSA PEM keys | `tests/ringly.p0.test.ts` | Passed |
| 3 | Suppressed number blocked with zero provider call | `tests/ringly.p0.test.ts` | Passed |
| 4 | Two users call same destination concurrently (different caller IDs) | `Promise.allSettled` race test → exactly 1 succeeds | Passed |
| 5 | Two users request same caller ID concurrently | `Promise.allSettled` race test → exactly 1 succeeds | Passed |
| 6 | Duplicate webhooks deduplicated + official signatures verified for all 5 providers (SignalWire SHA-256, Twilio `getExpectedTwilioSignature`, Telnyx Ed25519, Plivo `validateV3Signature`, Vonage HS256 JWT + `payload_hash` + `api_key`) | `tests/ringly.p0.test.ts` | Passed |
| 7 | Expired reservation rejected with no provider contact | `tests/ringly.p0.test.ts` | Passed |
| 8 | Network timeout (`ECONNABORTED` via mocked `axios.post`) holds `uncertain` reservation (expiry job refuses to release it) | `tests/ringly.p0.test.ts` | Passed |
| 8b | Unconfigured live provider fails closed with `PROVIDER_CREDENTIALS_MISSING` and zero HTTP calls | `tests/ringly.p0.test.ts` | Passed |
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

## P1, Global Numbers, Live Adapters, Privacy, Snapshot & Security Tests (`tests/ringly.p0.test.ts`)

| Test Scenario | Status |
|---|---|
| Incoming callback routes to most recent outbound rep without blocking active outbound reservation | Passed |
| Deactivation during active call blocks new calls, bumps `sessionVersion`, holds reservation until verified | Passed |
| Emergency calling (`911`, `112`, `999`) and premium-rate (`+1900`) strictly blocked | Passed |
| CSV formula neutralization (`=CMD`, `  +SUM`, `@HYPERLINK`) | Passed |
| Global phone number pool: any active workspace user can select any approved caller ID even if `isSharedPool` is false | Passed |
| Live adapter `buildVoiceAnswerResponse()` generates valid Twilio TwiML XML and Vonage NCCO JSON | Passed |
| Independent per-user `CallScript` ownership (`ownerUserId`) with zero Admin-to-rep sync | Passed |
| Renaming or archiving a category preserves historical call & contact snapshots | Passed |
| Saved recording segments persist independently of outcome logging | Passed |
| Reminders are strictly private per user and due-reminder job notifies only the owner | Passed |
| Single-company workspace exposes `companyProfile` defaults | Passed |

## Must Be Verified With Live Credentials & Neon Before Production Cutover
- Backup Neon database and run `npx prisma migrate deploy` (applies `0005_live_calling_only` non-destructively; confirm existing row counts preserved).
- Enter real carrier credentials in **Admin → Providers** and execute **Verify Connection** for SignalWire, Twilio, Telnyx, Plivo, and Vonage.
- Set public HTTPS `APP_URL`, register Event/Answer/Recording webhook URLs on each carrier console, and verify live inbound/outbound PSTN audio, recording ingestion into PostgreSQL `BYTEA`, and signed webhook acceptance.
- Temporarily pause/disconnect Neon on staging to verify live HTTP `503 DATABASE_UNAVAILABLE` responses and zero false-success writes.
- Independent third-party security audit & country-specific legal/consent approval.
