# Security Model & Controls

Ringly enforces defense-in-depth across authentication, authorization, cryptography, telephony fraud prevention, webhook verification, and frontend rendering.

---

## 1. Authentication & Session Security

- **Password Hashing:** `crypto.scryptSync` with per-user 16-byte CSPRNG salt and constant-time comparison (`crypto.timingSafeEqual`).
- **Access Tokens:** Short-lived HS256 JWT (15-minute expiry), held **strictly in JS memory** (never in `localStorage` or `sessionStorage`).
- **Refresh Tokens:** Rotating 7-day refresh tokens stored as SHA-256 hashes server-side and delivered in `HttpOnly; Secure; SameSite=None; Partitioned` cookies (host-only).
- **CSRF Protection:** State-changing cookie routes require either a matching `Origin`/`Host` header or the custom header `X-Requested-With: RinglyClient`.
- **Session Revocation:** Every token encodes the user's `sessionVersion`. Password resets and Admin deactivation increment `sessionVersion`, immediately invalidating all access tokens, refresh tokens, and connected Socket.IO sessions.
- **TOTP MFA (RFC 6238):** Built-in 6-digit authenticator setup with AES-256-GCM encrypted base32 secret and 6 single-use SHA-256-hashed recovery codes.
- **Non-Enumerating Password Reset:** `POST /api/auth/forgot-password` returns the exact same generic message regardless of whether an email exists and never outputs reset tokens to the public requester or logs.
- **Manual Link Mode:** When Resend is not configured, Admins generate cryptographically random single-use 1-hour invitation and password reset links. Only SHA-256 hashes are persisted.

---

## 2. Authorization & Strict Isolation Matrix

Every protected route verifies the JWT, `user.status === 'ACTIVE'`, `sessionVersion`, `workspaceId`, and role (`ADMIN` vs `USER`). Unauthorized record lookups return **`404 Not Found`** to prevent resource enumeration (IDOR).

| Resource | Company Admin | Company Normal User |
|---|---|---|
| Shared contacts (view/edit/shared notes) | Yes | Yes |
| Dynamic categories (create/edit/archive) | Yes | Read-only |
| Assign/reassign contacts | Yes | No (`403`) |
| Archive contact | Any in company | Unassigned or own assigned |
| Export all contacts CSV | Yes (audited) | No (`403`) |
| Call history & private notes | All in company | **Own only** (`404` otherwise) |
| Call recordings & playback grants | All in company | **Own only** (`404` otherwise) |
| Follow-ups | All in company | **Own only** (`404` otherwise) |
| Personal reminders (`/my-reminders`) | **Own only (no Admin bypass)** | **Own only** (`404` otherwise) |
| Personal call scripts (`/my-scripts`) | **Own only (not synced)** | **Own only** (`404` otherwise) |
| User profile (`name`, `timezone`) | Own only (`403` on others) | Own only |
| Provider credentials / config | Write-only (never echoed back) | Hidden (`403`) |
| Caller IDs | All in company | Shared pool + assigned only |
| Suppression list (add) | Yes | Yes (instant) |
| Suppression list (remove) | Yes (audited, non-legal blocks only) | No (`403`) |
| Audit logs & manual reservation release | Yes | No (`403`) |

---

## 3. Secrets & Cryptography

- **Provider Credentials & MFA Secrets:** Encrypted with `AES-256-GCM` (random 12-byte IV, authenticated 16-byte tag) using `ENCRYPTION_KEY` held strictly outside the database.
- **No Secret Leakage:** Encrypted provider blobs are stripped before returning provider views to Admin APIs; normal users never receive provider connection objects at all.
- **Strict Startup Validation:** `DATABASE_URL` is strictly required in every non-test environment (startup exits immediately if missing or invalid). In `production` and `staging`, `ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET` (`>= 32` chars each) are mandatory and startup fails fast if unset or too short. Ephemeral CSPRNG key generation is confined strictly to local development and automated tests (with loud warnings logged).

---

## 4. Webhook Hardening

- **Raw Body Capture:** Express bypasses JSON parsing on `/api/webhooks/*` so signatures verify against exact unmodified wire bytes.
- **Provider-Specific Verification:**
  - SignalWire: HMAC-SHA256 hex (fallback HMAC-SHA1)
  - Twilio: HMAC-SHA1 base64
  - Telnyx: Ed25519 asymmetric + 300s timestamp replay guard
  - Plivo: HMAC-SHA256 base64 with `X-Plivo-Signature-V3-Nonce`
  - Vonage: HS256 JWT in `Authorization: Bearer` header
- **Deduplication & Immutability:** Every webhook event records `providerEventId`. Duplicates return `200 OK` (`deduplicated: true`) without creating duplicate calls, notifications, or charges. Terminal call states (`completed`, `failed`, `missed`, `voicemail`, `cancelled`) cannot be overwritten by stale/out-of-order webhooks.

---

## 5. Input Validation, XSS, CSV & SSRF

- All mutating REST endpoints validate payloads with **Zod**.
- Contact website and LinkedIn URLs reject non-`http:` / non-`https:` schemes (`javascript:`, `data:`).
- **CSV Export Formula Neutralization:** Cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (including after leading whitespace or control characters) are prefixed with `'` before quoting.
- **Security Headers:** `helmet` enforces safe headers; CSP restricts scripts, fonts, connections, and media in production.
- **Audit Trail:** All sensitive admin actions, tampered call requests, suppression changes, CSV imports/exports, recording accesses, offboarding, and manual reservation releases write immutable audit entries.
