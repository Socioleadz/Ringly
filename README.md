# Ringly

Self-hosted **single-company** CRM and multi-provider outbound/inbound calling workspace built with React 19, TypeScript, Express, Socket.IO, and Vite.

Ringly unifies **SignalWire**, **Twilio**, **Telnyx**, **Plivo**, and **Vonage** inside a distraction-free calling console with strict backend authorization, dynamic categories with immutable historical snapshots, private per-user scripts and reminders, recorded call segments, compliance enforcement, and team target tracking.

> **Important:** Ringly is designed for **one company only**. The first account created during `/setup` initializes the company profile and becomes the Administrator. Additional team members join via single-use invitation links created by the Admin. There is no multi-tenant SaaS signup and no demo/sandbox workspace.

---

## Core Features

- **Single-Company Branding & Admin Control:** Configure company name, logo, website, email, phone, and address from `/company-settings`. Changes immediately update the sidebar, browser header, and sign-in screen.
- **5 Telephony Providers:** Unified adapter layer for SignalWire, Twilio, Telnyx, Plivo, and Vonage with AES-256-GCM encrypted credentials and webhook verification.
- **Distraction-Free Calling Screen:** When a call starts, unrelated navigation and chrome hide automatically so reps focus on live audio controls, waveforms, recording consent, private scripts, and post-call outcome logging.
- **Dynamic Categories + Immutable Snapshots:** Admins create, edit, and archive/delete categories dynamically. Historical call records and follow-ups preserve the category name, user name, and contact name snapshots from the time they were created — deleting a category or user never alters history.
- **Private Scripts, History, Recordings & Reminders:**
  - Each user owns independent private call scripts (Admins cannot silently overwrite user scripts).
  - Recording playback uses signed short-lived streams accessible only to the owning caller and the Admin.
  - Reminders at `/my-reminders` are strictly private to their owner — not even Admins can read another user's reminders.
- **Follow-Ups & Custom Date Scheduling:** Create, edit, complete, and reschedule follow-ups with a calendar/date-time picker (no forced `+1 day` presets) and timezone-safe storage.
- **Backend-Authorized Calling & Compliance:** Every dial validates E.164 normalization, emergency-number blocks (`911`, `112`, `999`), suppression list checks, calling hours, geo permissions, caller ID reservation locks, and spend caps before invoking a carrier.
- **Daily Targets & Analytics:** Admins assign company-wide and per-user daily call and meeting targets. Analytics charts track volume, outcomes, talk time, and target attainment.
- **Strict Neon PostgreSQL Persistence:** PostgreSQL (via Prisma `7.10.1` and `@prisma/adapter-pg`) is the **only** persistent data source in both development and production. The server fails fast on startup if `DATABASE_URL` is missing, invalid, or unreachable, and recorded audio segments are stored directly in PostgreSQL `BYTEA` (`RecordingAudioSegment`). Zero `.data/` JSON files or silent fallbacks exist in runtime code.

---

## URL Routes

Every screen is backed by a real browser URL (`pushState` + `popstate`) and supports hard refresh in both development and production.

### Public & Authentication Routes
| Path | Description |
| :--- | :--- |
| `/login` | Standard email/password sign-in (with optional TOTP MFA) |
| `/setup` | First-time single-company initialization (locked with `409` after setup) |
| `/forgot-password` | Request a password reset link |
| `/invite?invite=...` | Accept a single-use team invitation link |
| `/reset-password?reset=...` | Set a new password using a reset token |

### Authenticated Workspace Routes
| Path | Access | Description |
| :--- | :--- | :--- |
| `/today` | All users | Daily KPI overview, targets, overdue follow-ups, quick actions |
| `/dialer` | All users | Softphone keypad, caller ID selector, active call screen, outcome logger |
| `/contacts` | All users | Contact directory, search, dynamic category filters, notes, CSV import |
| `/call-history` | All users (scoped) | Call logs, outcome filters, authorized recording playback |
| `/follow-ups` | All users (scoped) | Create, reschedule, edit, and complete follow-ups |
| `/my-reminders` | Private owner-only | Personal reminders and overdue due-date alerts |
| `/my-scripts` | Private owner-only | Individual call scripts, objections, and live call reference |
| `/analytics` | All users (scoped) | Charts for call volume, connect rate, outcomes, and targets |
| `/compliance` | All users (Admin edits) | Suppression list, calling hours, recording consent policies, audit logs |
| `/company-settings` | Admin only | Company profile, branding logo, and dynamic categories |
| `/providers` | Admin only | Carrier connections, encrypted credentials, caller ID pool, geo/rate caps |
| `/team-and-targets` | Admin only | Team directory, invitations, user status/deactivation, daily call targets |
| `/settings` | All users | Personal profile, timezone, theme (light/dark/system), password, MFA |

---

## Quick Start (Local Node.js + Neon PostgreSQL)

**Prerequisites:** Node.js 22+, npm, and a Neon PostgreSQL database (`neondb`).

```bash
# 1. Install dependencies
npm ci

# 2. Create environment file
cp .env.example .env

# 3. Generate strong secrets and configure Neon URLs in .env
#    DATABASE_URL  (pooled Neon connection string, -pooler host)
#    DIRECT_URL    (direct unpooled Neon connection string for migrations)
openssl rand -hex 32   # ENCRYPTION_KEY
openssl rand -hex 32   # JWT_ACCESS_SECRET
openssl rand -hex 32   # JWT_REFRESH_SECRET

# 4. Generate Prisma 7 client and apply migrations safely (never resets data)
npx prisma generate
npx prisma migrate deploy

# 5. Run in development mode (http://localhost:3000)
npm run dev
```

For production with Node.js:

```bash
npm run build
NODE_ENV=production npm start
```

Open `http://localhost:3000/setup` on first launch to create your company profile and Admin account.

---

## Quick Start (Docker Compose)

Docker Compose builds the multi-stage production image and connects directly to your external Neon PostgreSQL database (no local database volume is needed because all records and audio segments live in PostgreSQL).

```bash
# 1. Copy environment template and configure required values
cp .env.example .env
# Edit .env and set DATABASE_URL, DIRECT_URL, ENCRYPTION_KEY, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and APP_URL

# 2. Apply migrations to Neon before starting (one-time per release)
npx prisma migrate deploy

# 3. Build and start in the background
docker compose up -d --build

# 4. Check container & database readiness health
docker compose ps
docker compose logs -f ringly
```

Visit `http://localhost:3000/setup` to initialize your company.

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Express + Socket.IO + Vite dev server on port `3000` |
| `npm run build` | Build the production frontend bundle into `dist/` |
| `npm start` | Start the production Express server (`tsx server.ts`) |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm test` | Run automated Vitest P0 & P1 test suite |

---

## Documentation Index

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System design, data persistence, routing, real-time events, and privacy boundaries
- [`API.md`](./API.md) — REST endpoints, authentication model, and webhook routes
- [`PROVIDERS.md`](./PROVIDERS.md) — SignalWire, Twilio, Telnyx, Plivo, and Vonage configuration guides
- [`COMPLIANCE.md`](./COMPLIANCE.md) — Suppression, calling hours, recording consent, and snapshot retention rules
- [`SECURITY.md`](./SECURITY.md) — Cryptography, RBAC, session rotation, CSRF, and upload protections
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Docker Compose, reverse proxy HTTPS, backups, and env var checklist
- [`TEST_REPORT.md`](./TEST_REPORT.md) — Automated test suite coverage and verification checklist
