# Deployment Guide

Ringly deploys cleanly via Docker (`Dockerfile` / `docker-compose.yml`), Render (free tier + Neon free tier), or Node.js 22+. **Neon PostgreSQL is required** for all persistent data including recorded audio segments (`BYTEA`). No local disk storage volume is used.

## Required Environment Variables

Create a `.env` file from `.env.example`:

```bash
cp .env.example .env
```

Generate three unique 256-bit secrets:

```bash
openssl rand -hex 32   # Use for ENCRYPTION_KEY
openssl rand -hex 32   # Use for JWT_ACCESS_SECRET
openssl rand -hex 32   # Use for JWT_REFRESH_SECRET
```

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes (all non-test envs)** | Pooled Neon PostgreSQL connection string (`-pooler` host, `sslmode=require`) |
| `DIRECT_URL` | **Yes (migrations)** | Direct unpooled Neon PostgreSQL connection string used by `prisma migrate deploy` |
| `ENCRYPTION_KEY` | **Yes (prod/staging)** | AES-256-GCM key (`>= 32` chars) encrypting provider credentials and MFA secrets at rest |
| `JWT_ACCESS_SECRET` | **Yes (prod/staging)** | Signing secret (`>= 32` chars) for short-lived Bearer access tokens |
| `JWT_REFRESH_SECRET` | **Yes (prod/staging)** | Signing secret (`>= 32` chars) for HttpOnly refresh token cookies |
| `APP_URL` | **Yes (prod)** | Public HTTPS origin (used for carrier webhooks and browser microphone permissions) |
| `PORT` | Optional | Listening port (defaults to `3000`) |
| `PG_POOL_MAX` | Optional | Max PostgreSQL pool size (defaults to `10`) |
| `RESEND_API_KEY` | Optional | Enables email delivery for invitations and password resets (uses manual links when unset) |
| `RESEND_FROM_EMAIL` | Optional | Verified sender address for Resend |
| `SIGNALWIRE_WEBHOOK_SECRET` | Optional | Webhook verification secret for SignalWire |
| `TWILIO_WEBHOOK_SECRET` | Optional | Auth token / webhook secret for Twilio |
| `TELNYX_PUBLIC_KEY` | Optional | Ed25519 public key for Telnyx webhook verification |
| `PLIVO_WEBHOOK_SECRET` | Optional | Signature secret for Plivo |
| `VONAGE_WEBHOOK_SECRET` | Optional | Signature secret for Vonage |

> Never commit `.env` to source control. It is excluded by `.gitignore` and `.dockerignore`.
> Startup fails fast if `DATABASE_URL` is missing, invalid, unreachable, or missing required tables/migrations.

---

## Database Setup & Migrations (Neon PostgreSQL)

Run against your Neon database before launching the server:

```bash
# 1. Generate Prisma 7.10.1 client
npx prisma generate

# 2. Check existing migration status safely
npx prisma migrate status

# 3. Apply pending migrations safely (additive — does NOT reset, drop, or truncate data)
npx prisma migrate deploy
```

> Never run `prisma migrate reset` on a database containing live records. Take a Neon branch snapshot or `pg_dump` backup before applying migrations in production.

---

## Option 1: Docker Compose

```bash
# Ensure DATABASE_URL, DIRECT_URL, and secrets are set in .env
npx prisma migrate deploy

# Build image and start Ringly in detached mode
docker compose up -d --build

# Verify container & PostgreSQL readiness (/api/health/ready returns 200 or 503)
docker compose ps
docker compose logs -f ringly
```

### Stopping & Upgrading

```bash
# Stop safely (all data remains in Neon PostgreSQL)
docker compose down

# Apply any new additive migrations, then rebuild and restart
npx prisma migrate deploy
docker compose up -d --build
```

---

## Option 2: Render (Free Tier) + Neon (Free Tier)

1. Provision a free Neon PostgreSQL project and note both the **pooled** (`DATABASE_URL`) and **direct** (`DIRECT_URL`) connection strings.
2. Run `npx prisma migrate deploy` locally (with `DATABASE_URL` and `DIRECT_URL` set) so all migrations including `0004_strict_postgres_storage` are applied.
3. Deploy the repository on Render using `render.yaml` (`plan: free`, `env: docker`, `healthCheckPath: /api/health/ready`).
4. Set `DATABASE_URL`, `DIRECT_URL`, `APP_URL`, and optional provider/Resend secrets in Render's Environment settings.

---

## Option 3: Direct Node.js Deployment

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
NODE_ENV=production npm start
```

The server listens on `0.0.0.0:3000` (or `PORT`) **only after** `validateStartupEnv()` and `verifyDatabaseConnection()` succeed.

---

## Reverse Proxy & HTTPS

In production, place Ringly behind an HTTPS reverse proxy (Caddy, Nginx, Traefik, Render, or Cloud Run) forwarding to `http://127.0.0.1:3000`:

- Forward WebSocket upgrade headers (`Upgrade` and `Connection`) for `/socket.io`.
- Forward `X-Forwarded-Proto` and `X-Forwarded-For` (`trust proxy` is enabled in `server.ts`).
- Do **not** buffer or alter raw request bodies on `/api/webhooks/*` or `/api/calls/*/recording/segments`.
- Configure health/readiness probes against `GET /api/health/ready` (returns `503` if PostgreSQL is unreachable).

---

## First-Time Setup Checklist

1. Open `https://ringly.yourcompany.com/setup`.
2. Enter your **company name**, **Admin full name**, **email**, and **password** (min 8 chars).
3. In `/company-settings`, add your company logo, contact info, and dynamic categories.
4. In `/providers`, enter live credentials and register caller ID numbers for your chosen carriers.
5. In `/compliance`, configure calling hours, jurisdiction recording consent rules, and spend caps.
6. In `/team-and-targets`, invite your team and set daily call/meeting targets.

---

## Backups

Back up **Neon PostgreSQL** directly using Neon branching / point-in-time restore or `pg_dump` (this includes all business tables and recorded audio binaries stored in `RecordingAudioSegment`):

```bash
pg_dump "$DIRECT_URL" --format=custom --file="ringly-backup-$(date +%Y%m%d).dump"
```

To verify or restore into a separate recovery branch:

```bash
pg_restore --clean --if-exists --dbname="$RECOVERY_DIRECT_URL" ringly-backup-YYYYMMDD.dump
```
