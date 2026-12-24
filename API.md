# API Reference

All API endpoints are mounted under `/api` on the same origin as the frontend and return `Cache-Control: no-store, no-cache, must-revalidate, private`. Protected routes require `Authorization: Bearer <accessToken>`. Cookie-based endpoints (`/auth/refresh`, `/auth/logout`) enforce CSRF origin checks. If PostgreSQL becomes unavailable at runtime, API routes return HTTP `503` with `{ "error": { "code": "DATABASE_UNAVAILABLE", "message": "..." } }`.

## Health & Metadata

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Live PostgreSQL health check (`200` when connected, `503` when DB is unavailable) |
| `GET` | `/api/health/ready` | Public | Readiness probe executing `SELECT 1` against Neon (`200` ready / `503` unavailable) |
| `GET` | `/api/meta/capabilities` | Public | Carrier capability registry, rate table, and email mode |
| `GET` | `/api/company` | Public | Safe single-company branding metadata and `initialized` flag |

## Authentication & Sessions

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | First-time setup (creates the single company + Admin; returns `409 SINGLE_COMPANY_ONLY` if already initialized) |
| `POST` | `/api/auth/login` | Public | Email/password login (prompts `mfaRequired: true` when TOTP is enabled) |
| `POST` | `/api/auth/refresh` | HttpOnly cookie | Rotates refresh token cookie and returns a new short-lived access token |
| `POST` | `/api/auth/logout` | HttpOnly cookie | Revokes current refresh session and clears cookie |
| `POST` | `/api/auth/forgot-password` | Public | Generates a reset token (via Resend if configured, or manual link notice) |
| `POST` | `/api/auth/reset-password` | Public | Consumes reset token, updates password, revokes all active sessions |
| `POST` | `/api/auth/invitations/accept` | Public | Consumes single-use invitation link and activates user account |

> Demo/sandbox endpoints (`/api/auth/sandbox`, `/api/auth/sandbox-switch`) have been completely removed.

## Workspace Bootstrap & User Profile

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bootstrap` | User | Loads role-scoped initial workspace payload (company, users, caller IDs, contacts, categories, scripts, calls, follow-ups, private reminders, targets, notifications) |
| `PATCH` | `/api/me` | User | Update own profile (`name`, `jobTitle`, `timezone`, `themePreference`, `defaultCallerIdId`, `notificationsEnabled`) |
| `POST` | `/api/me/change-password` | User | Update password and rotate session version |
| `POST` | `/api/me/mfa/setup` / `verify` / `disable` | User | Manage TOTP two-factor authentication |
| `POST` | `/api/notifications/read-all` | User | Mark all of the signed-in user's notifications as read |

## Company Settings & Dynamic Categories

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `PATCH` | `/api/admin/company` | Admin | Update company name, address, email, phone, website, and logo (https URL or base64 png/jpeg/webp) |
| `GET` | `/api/categories` | User | List active categories |
| `POST` | `/api/admin/categories` | Admin | Create a new category |
| `PATCH` | `/api/admin/categories/:id` | Admin | Rename or update a category (historical snapshots remain unchanged) |
| `DELETE` | `/api/admin/categories/:id` | Admin | Archive/soft-delete a category without deleting historical records |

## Contacts, Scripts, Follow-Ups & Private Reminders

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/contacts` | User | List or create contacts |
| `PATCH` / `DELETE` | `/api/contacts/:id` | User / Admin | Update or archive contact |
| `POST` | `/api/contacts/:id/notes` | User | Append shared note |
| `POST` | `/api/contacts/import` | User (if allowed) / Admin | Bulk CSV import with normalization & validation |
| `GET` / `POST` | `/api/scripts` | User (owner-only) | List or create the caller's own private call scripts |
| `PATCH` / `DELETE` | `/api/scripts/:id` | Owner-only | Edit or archive the caller's own script |
| `GET` / `POST` | `/api/follow-ups` | User (scoped) | List or create follow-ups (Admin sees all; User sees own) |
| `PATCH` / `DELETE` | `/api/follow-ups/:id` | Owner / Admin | Update, reschedule custom due date, or complete follow-up |
| `GET` / `POST` | `/api/reminders` | Owner-only | List or create strictly private personal reminders |
| `PATCH` / `DELETE` | `/api/reminders/:id` | Owner-only | Update, reschedule, complete, or delete own reminder (**no Admin access**) |

## Calling, Recordings & Compliance

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/calls/authorize` | User | Runs compliance, suppression, calling hours, geo, spend cap, and atomic lock checks against the global caller ID pool; returns reservation + live provider `browserToken` (or `browserTokenError`) |
| `POST` | `/api/calls/initiate` | User | Initiates a live provider call strictly from an active reservation (rejects tampered destination/caller ID; fails closed with `PROVIDER_CREDENTIALS_MISSING` when unconfigured) |
| `POST` | `/api/calls/:id/end` | Owner / Admin | Ends active call via live provider REST API and releases locks |
| `POST` | `/api/calls/:id/outcome` | Owner / Admin | Saves call outcome, private notes, and optional scheduled callback |
| `POST` | `/api/calls/:id/recording/start` / `stop` | Owner / Admin | Triggers live provider recording control and records consent/event timeline |
| `POST` | `/api/calls/:id/recording/segments` | Owner / Admin | Uploads raw audio recording segment into PostgreSQL `BYTEA` (`RecordingAudioSegment`) |
| `GET` | `/api/calls/:id/recording/access` | Owner / Admin | Mints a short-lived signed 120s playback grant URL for authorized users (`404 RECORDING_AUDIO_UNAVAILABLE` if no real audio exists) |
| `GET` | `/api/calls/:id/recording/stream` | Signed grant / Bearer | Streams audio bytes directly from PostgreSQL `BYTEA` (with HTTP range support) |
| `GET` / `POST` | `/api/suppression` | User / Admin | View or add opt-out/DNC numbers |
| `DELETE` | `/api/suppression/:id` | Admin | Remove a suppression entry with mandatory reason |

> Simulation endpoints (`/api/calls/simulate-incoming`, `simulateLostProviderResponse`) have been completely removed. All frontend API calls in `src/api/httpClient.ts` and backend provider REST calls use **`axios`**.

## Administration, Providers & Webhooks

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `PATCH` | `/api/admin/providers/:id` | Admin | Configure live provider (`enabled`, spend cap, geo list, webhook URLs, and encrypted partial-merge credentials) |
| `POST` | `/api/admin/providers/:id/verify` | Admin | Runs live credential verification against the carrier API before marking `status = "connected"` |
| `DELETE` | `/api/admin/providers/:id/credentials` | Admin | Clears encrypted provider credentials and disconnects the provider |
| `POST` | `/api/admin/caller-ids` / `PATCH` | Admin | Register and manage global workspace caller ID numbers (all active users can select any approved number) |
| `PATCH` | `/api/admin/settings` | Admin | Update workspace compliance, calling hours, rate limits, spend caps, and retention |
| `PATCH` | `/api/admin/recording-policies/:id` | Admin | Update jurisdiction recording consent policy |
| `POST` | `/api/admin/invitations` | Admin | Create a single-use team invitation link |
| `PATCH` | `/api/admin/users/:id` | Admin | Update role, status, job title, or daily target (rejects editing another user's `name` or `timezone` with `403`) |
| `POST` | `/api/admin/users/:id/deactivate` | Admin | Deactivate user, revoke all sessions, release active locks |
| `PUT` | `/api/admin/targets` | Admin | Set company-wide or per-user daily call and meeting targets |
| `POST` | `/api/webhooks/:provider` | Signature-verified | Event & status webhooks (`signalwire`, `twilio`, `telnyx`, `plivo`, `vonage`); dual JSON + `application/x-www-form-urlencoded` parsing |
| `GET` / `POST` | `/api/webhooks/:provider/answer` | Signature-verified | Server-controlled XML/NCCO Voice Answer webhooks using strictly the active reservation |
| `POST` | `/api/webhooks/:provider/recording` | Signature-verified | Recording status webhooks; downloads real recording media via authenticated `axios` proxy into PostgreSQL `BYTEA` |
