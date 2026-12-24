# Architecture Overview

Ringly is a full-stack TypeScript monorepo serving a React 19 SPA and an Express + Socket.IO backend from a single HTTP server on port `3000`, backed strictly by **Neon PostgreSQL** via Prisma `7.10.1`.

## High-Level Architecture

```
Browser (React 19 + Vite + Tailwind CSS v4)
  ├── Pages → Components → Hooks → Services → API (src/api/httpClient.ts via axios)
  ├── WebRTC Manager (src/services/webrtc.service.ts + src/hooks/useWebRTC.ts)
  ├── Client URL Router (pushState / popstate in src/App.tsx)
  ├── In-memory Access Token + HttpOnly Refresh Cookie (CSRF-protected)
  ├── localStorage limited strictly to UI theme preference ("ringly-theme")
  ├── Service Worker (Workbox: static shell only; /api/, /socket.io/, *.zip are NetworkOnly)
  └── Socket.IO real-time sync client
          │
          ▼  HTTPS / WSS (same-origin, Cache-Control: no-store on all /api/* responses)
Express + Socket.IO Server (server.ts)
  ├── Startup Gate: validateStartupEnv() + verifyDatabaseConnection() (SELECT 1 + 23 tables)
  ├── Helmet security headers + cookie-parser + raw body & urlencoded webhook parsing
  ├── Strict Modular MVC API (server/routes/index.ts → server/modules/<domain>/)
  │     └── Routes → Validations (Zod) → Controllers → Services → Database (PgRinglyStore)
  ├── Live-Only Telephony Provider Modules (server/providers/adapters.ts)
  │     └── signalwire · twilio · telnyx · plivo · vonage (all REST calls via axios)
  ├── Global Error Middleware (server/middleware/error.middleware.ts)
  │     └── Maps DB outages → 503 DATABASE_UNAVAILABLE, P2002/P2003 → 409, P2025 → 404
  └── Strict PostgreSQL Store (server/database/pgStore.ts + prisma.ts + mappers.ts)
        └── Neon PostgreSQL (23 tables, advisory locks, RecordingAudioSegment BYTEA)
```

## Persistence Model (Strict Neon PostgreSQL)

Ringly enforces **Neon PostgreSQL as the sole persistent data source** in development, staging, and production:

- **Fail-Fast Startup:** `server/config/env.ts` (`validateStartupEnv()`) rejects missing or non-PostgreSQL `DATABASE_URL` values immediately, and enforces 32+ character `ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET` in `production` and `staging`. `server/database/prisma.ts` (`verifyDatabaseConnection()`) runs `SELECT 1` and verifies all 23 required tables exist before `httpServer.listen()`.
- **No Fallback Storage:** Disk JSON files (`.data/ringly-store.json`), disk audio files (`.data/recordings/`), in-memory runtime caches, and mock data fallbacks have been completely removed from `server/` and `server.ts`.
- **Transactional Concurrency (`PgRinglyStore`):** Multi-step writes execute inside real `prisma.$transaction` blocks guarded by `SELECT pg_advisory_xact_lock(739104281)` so concurrent reservations, caller-ID locks, and spending-cap holds remain serialized across instances. Failed writes roll back and throw loudly.
- **Audio Recordings (PostgreSQL `BYTEA`):** Recorded audio segments are stored directly in the `RecordingAudioSegment` table (`BYTEA`) with `@@unique([callId, filename])`. Uploads verify call ownership first, store bytes in PostgreSQL, commit call metadata in a transaction, and perform compensating row cleanup if the metadata transaction fails. Missing real audio segments return `404 RECORDING_SEGMENT_MISSING`.
- **Runtime Outage Handling:** If Neon disconnects at runtime, requests return HTTP `503 DATABASE_UNAVAILABLE`, errors are logged, and `/api/health` and `/api/health/ready` return HTTP `503`.
- **Test Isolation:** Unit tests use `tests/inMemoryStore.ts`, which lives exclusively under `tests/` and is never imported by `server/` or `src/`.

## Frontend Layering & PWA Safety

- **Modular Frontend:** `Pages → Components → Hooks → Services → API` (`src/api/`, `src/services/`, `src/hooks/`, `src/components/`, `src/pages/`).
- **No Stale Authoritative Data:** Workbox precaches only static shell assets (JS/CSS/HTML/icons/fonts), cleans up outdated caches, and enforces `NetworkOnly` for `/api/`, `/socket.io/`, and `.zip`. Every `/api/*` HTTP response sets `Cache-Control: no-store, no-cache, must-revalidate, private`.

## Single-Company Policy

- The first call to `POST /api/auth/register` (via `/setup`) creates the sole company workspace and its first `ADMIN` user.
- Subsequent registration attempts return `409 SINGLE_COMPANY_ONLY`.
- Additional users join exclusively via single-use Admin-issued invitation links (`/invite?invite=<token>`).
- `GET /api/company` exposes only safe public branding metadata (`name`, `logoUrl`, `website`, `email`, `phone`, `address`, `initialized`) for the sign-in screen.

## Data Privacy & Isolation Boundaries

| Resource | Regular User (`USER`) | Administrator (`ADMIN`) |
| :--- | :--- | :--- |
| **Contacts & Categories** | Read shared company contacts & categories (edit per workspace permissions) | Full CRUD + archive/delete categories |
| **Call History & Private Notes** | Own calls only | All company calls |
| **Recording Playback** | Own call recordings only (via signed 120s stream URL) | All company call recordings |
| **Follow-Ups** | Own follow-ups only | All company follow-ups |
| **Call Scripts (`/my-scripts`)** | Own scripts only (never synced with others) | Own scripts only (separate from user scripts) |
| **Personal Reminders (`/my-reminders`)** | Own reminders only | Own reminders only (**no Admin bypass**) |
| **User Profile (`name`, `timezone`)** | Own profile only | Own profile only (`403` when attempting to edit another user's `name`/`timezone`) |
| **Providers, Credentials & Audit Logs** | Denied (`403`) | Full access (credentials encrypted at rest) |

## Immutable Historical Snapshots

Deleting or renaming a **category**, **user**, or **contact** never mutates or cascades into historical records:

- `CallRecord` stores `userNameSnapshot`, `contactNameSnapshot`, `companyNameSnapshot`, and `categoryNameSnapshot`.
- `FollowUp` stores `ownerNameSnapshot`, `contactName`, `companyName`, and `categoryNameSnapshot`.
- `Reminder` stores `contactNameSnapshot`.
- Deleting a category sets `archived: true` and leaves historical snapshots intact.

## Background Jobs (`server.ts`)

Every 15 seconds, three idempotent server jobs execute against PostgreSQL via `Promise.allSettled` (logging any DB errors):

1. `runReservationExpiryJob(store)` — releases stale `reserved` caller ID / contact locks past TTL.
2. `runOverdueFollowUpJob(store)` — emits overdue follow-up notifications and Socket.IO updates.
3. `runDueRemindersJob(store)` — sends strictly private owner-scoped `ReminderDue` notifications and Socket.IO events.

## Real-Time Synchronization

Socket.IO authenticates clients using the short-lived JWT access token passed via `handshake.auth.token`, verifying the active user directly against PostgreSQL (`store.findActiveUserById`). Connections are scoped to:

- `workspace:<workspaceId>` (company-wide events like `CategoryUpdated`, `CompanyUpdated`, `CallerIDReserved`)
- `user:<userId>` (private events like `ReminderDue`, personal `FollowUpDue`, `IncomingCall`)
- `workspace:<workspaceId>:admins` (Admin alerts like `SpendingLimitReached`, `UserDeactivated`)

## Prisma Schema & Migrations

- Multi-file schema under `prisma/schema/` (`base.prisma`, `auth.prisma`, `crm.prisma`, `telephony.prisma`, `system.prisma`) with `prisma.config.ts` (Prisma `7.10.1`).
- Ordered additive migrations under `prisma/migrations/`:
  - `0001_init` — baseline tables and enums
  - `0002_concurrency_indexes` — partial unique concurrency indexes
  - `0003_domain_expansion_and_checks` — reminders, tokens, voicemail, snapshots, and CHECK constraints
  - `0004_strict_postgres_storage` — additive columns, `RecordingAudioSegment` (`BYTEA`), and `JobRun`
  - `0005_live_calling_only` — switches `ProviderConnection.mode` to `'live'`, adds Answer/capability/webhook columns, and marks all existing `CallerIdNumber` records as `isSharedPool = true` (global availability)

## Live Provider Integration & Global Number Pool

- **Zero Sandbox / Simulation:** All synthetic WAV generation (`server/utils/audio.ts`), sandbox provider modes, and simulation endpoints have been removed. Unconfigured providers fail closed with `PROVIDER_CREDENTIALS_MISSING`.
- **Encrypted Credential Storage:** Provider secrets are encrypted via `AES-256-GCM` in `ProviderConnection.encryptedCredentials` and decrypted only in-memory inside server services for token minting, REST calling, recording control/download, and webhook verification.
- **Global Phone Numbers:** Every approved caller ID number is available to all active workspace users; individual user assignment gating has been removed from bootstrap, authorization, and Admin UI.
- **HTTP Transport Standardization:** All frontend API calls (`src/api/httpClient.ts`) and backend provider REST/media calls use `axios`.
