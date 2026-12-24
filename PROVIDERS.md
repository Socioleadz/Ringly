# Telephony Provider Research & Configuration Guide

Ringly supports **five** live browser-calling (WebRTC) telephony providers simultaneously behind one thin `TelephonyProviderAdapter` interface (`server/providers/types.ts`), with dedicated modules under `server/providers/*.provider.ts` using **`axios`** for all outbound REST API requests and recording media downloads.

> **Live-Only Enforcement:** All sandbox, simulation, and synthetic WAV fallback modes have been completely removed. Every provider requires valid credentials saved encrypted (`AES-256-GCM`) via **Admin → Providers** and verified via `POST /api/admin/providers/:id/verify`, plus a public HTTPS `APP_URL` for Answer, Event, and Recording webhooks.

| Provider | Module | WebRTC Browser SDK | Webhook Signing | Record Pause | Record Stop | Provider Spend Cap | Geo Permissions |
|---|---|---|---|---|---|---|---|
| **SignalWire** | `signalwire.provider.ts` | `@signalwire/js` | HMAC-SHA256 hex (`url + rawBody`, fallback HMAC-SHA1) | Yes (requires `control_id`) | Yes (`control_id`) | Yes | Yes |
| **Twilio** | `twilio.provider.ts` | `@twilio/voice-sdk` v2.x | `twilio.validateRequest` / `validateRequestWithBody` (HMAC-SHA1 base64) | Yes (REST API) | Yes (REST API) | Yes | Yes (Error `21421`) |
| **Telnyx** | `telnyx.provider.ts` | `@telnyx/webrtc` (`login_token`) | Ed25519 (`{timestamp}\|{rawBody}`, 300s replay guard) | Yes (Call Control v2) | Yes (Call Control v2) | Yes (Outbound Voice Profile) | Yes |
| **Plivo** | `plivo.provider.ts` | `plivo-browser-sdk` v2 (JWT) | `plivo.validateV3Signature` (HMAC-SHA256 + nonce) | No (use Stop) | Yes (REST API) | App-side only | Yes (Cause `2030`) |
| **Vonage** | `vonage.provider.ts` | `@vonage/client-sdk` (RS256 JWT) | HS256 JWT (`Authorization: Bearer`) + SHA-256 `payload_hash` + `api_key` check | No (NCCO control) | Yes | Yes (Fraud Defender / Credit) | Yes (Fraud Defender) |

> **Why Plivo and Vonage were added:** Both provide production WebRTC browser SDKs, server-controlled XML/NCCO outbound routing, cryptographic webhook signing, and international coverage — giving Ringly strong carrier redundancy beyond the core three providers.

---

## 1. SignalWire (Primary)

- **Official Docs:** https://developer.signalwire.com/compatibility-api/
- **Required Credentials (AES-256-GCM encrypted in PostgreSQL):**
  - `projectId`, `apiToken`, `spaceUrl`, `signingKey`
- **Webhook Endpoints:**
  - Event/Status: `POST /api/webhooks/signalwire`
  - Answer (LaML): `GET/POST /api/webhooks/signalwire/answer`
  - Recording: `POST /api/webhooks/signalwire/recording`
- **Webhook Signature Verification:**
  - Primary header: `X-Signalwire-SHA256-Signature` (HMAC-SHA256 hex)
  - Fallback header: `X-Signalwire-Signature` (HMAC-SHA1 hex)
  - Signed message: exact target URL + raw unparsed request body (`url + rawBody`)
- **Server-Controlled Outbound:**
  - Issues short-lived scoped WebRTC client tokens incapable of arbitrary PSTN dialing.
  - Originates PSTN legs via server-side Compatibility LaML API using only the `callerIdE164` and `destinationE164` stored on the active Ringly reservation.
- **Recording Controls & Limitations:**
  - Always pass an explicit `control_id` when starting recording. Hosted recordings are downloaded server-side via authenticated `axios` Basic Auth proxy into PostgreSQL `BYTEA`.

---

## 2. Twilio

- **Official Docs:** https://www.twilio.com/docs/voice/sdks/javascript
- **Required Credentials:**
  - `accountSid`, `authToken`, `apiKeySid` (least-privilege), `apiKeySecret`, `twimlAppSid`
- **Webhook Endpoints:**
  - Event/Status: `POST /api/webhooks/twilio`
  - Answer (TwiML): `GET/POST /api/webhooks/twilio/answer`
  - Recording: `POST /api/webhooks/twilio/recording`
- **Webhook Signature Verification:**
  - Header: `X-Twilio-Signature` verified via official `twilio.validateRequest` (form-encoded sorted POST params) and `twilio.validateRequestWithBody` (JSON payloads with `bodySHA256`).
- **Server-Controlled Outbound:**
  - Mints scoped `AccessToken` + `VoiceGrant` JWTs. The TwiML App Answer URL ignores client-supplied `To` / `CallerId` and emits `<Dial callerId="...">` strictly from the active server reservation.
- **Recording Controls & Limitations:**
  - Supports dual-channel recording (`record-from-answer-dual`) and REST API pause/resume/stop.
  - Geo Permissions default high-risk destinations to blocked (error **`21421`**).

---

## 3. Telnyx

- **Official Docs:** https://developers.telnyx.com/docs/voice/programmable-voice
- **Required Credentials:**
  - `apiKey` (v2), `publicKey` (Ed25519 webhook verification key), `credentialConnectionId`, `outboundVoiceProfileId`
- **Webhook Endpoints:**
  - Event/Status: `POST /api/webhooks/telnyx`
  - Answer: `GET/POST /api/webhooks/telnyx/answer`
  - Recording: `POST /api/webhooks/telnyx/recording`
- **Webhook Signature Verification:**
  - Headers: `telnyx-signature-ed25519` (base64), `telnyx-timestamp` (Unix seconds)
  - Signed payload: `{timestamp}|{rawBody}` verified with Ed25519 public key and **300-second replay protection**.
- **Server-Controlled Outbound:**
  - Issues `@telnyx/webrtc` `login_token` credentials and controls PSTN legs via Call Control v2 API (`axios`).
- **Recording Controls & Limitations:**
  - Call Control v2 actions: `record_start`, `record_pause`, `record_resume`, `record_stop`. Short-lived recording URLs are ingested into PostgreSQL `BYTEA` upon webhook arrival.

---

## 4. Plivo

- **Official Docs:** https://www.plivo.com/docs/voice/api/overview/
- **Required Credentials:**
  - `authId`, `authToken`, `appId` (optional `endpointUsername`)
- **Webhook Endpoints:**
  - Event/Status: `POST /api/webhooks/plivo`
  - Answer (XML): `GET/POST /api/webhooks/plivo/answer`
  - Recording: `POST /api/webhooks/plivo/recording`
- **Webhook Signature Verification:**
  - Headers: `X-Plivo-Signature-V3`, `X-Plivo-Signature-V3-Nonce` verified via official `plivo.validateV3Signature` (supports both `application/x-www-form-urlencoded` and JSON webhooks).
- **Server-Controlled Outbound:**
  - Plivo Browser SDK v2 authenticates using `loginWithAccessToken` (JWT). Answer URL XML emits `<Dial>` strictly from the Ringly reservation.
- **Recording Controls & Limitations:**
  - Supports stopping recordings via REST API and XML `<Record>`. Native mid-call pause is not supported (`supportsRecordPause: false`). Blocked countries return HTTP `403` / cause **`2030`**.

---

## 5. Vonage

- **Official Docs:** https://developer.vonage.com/en/voice/voice-api/overview
- **Required Credentials:**
  - `apiKey`, `apiSecret`, `applicationId`, `privateKey` (PEM), `signatureSecret` (HS256 webhook secret)
- **Webhook Endpoints:**
  - Event/Status: `POST /api/webhooks/vonage`
  - Answer (NCCO): `GET/POST /api/webhooks/vonage/answer`
  - Recording: `POST /api/webhooks/vonage/recording`
- **Webhook Signature Verification:**
  - Header: `Authorization: Bearer <JWT>` signed with account Signature Secret (HS256). Ringly additionally validates the SHA-256 `payload_hash` claim against the raw request body and confirms the `api_key` claim matches the configured Vonage account.
- **Server-Controlled Outbound:**
  - Voice Application `answer_url` emits a server-generated NCCO `connect` action using strictly the reservation's destination and caller ID.
- **Recording Controls & Limitations:**
  - Supports mono and split-stereo NCCO `record` actions. Vonage purges stored recordings after **30 days**; Ringly downloads recordings immediately via RS256 Application JWT `axios` proxy into PostgreSQL `BYTEA`. Mid-call pause is not supported (`supportsRecordPause: false`).

---

## Provider Setup Checklist (Per Account)

1. Create least-privilege API credentials (avoid root master keys where sub-keys exist).
2. Configure **provider-side** geographic permissions matching Ringly's allowed countries.
3. Configure **provider-side** daily/monthly spending limits and fraud alerts as an independent defense layer.
4. Set `APP_URL` to your public HTTPS domain (e.g., `https://ringly.yourdomain.com`). Do **not** store provider API secrets in `.env`.
5. Enter credentials in **Admin → Providers** (encrypted at rest in PostgreSQL via `AES-256-GCM`) and click **Verify Connection**.
6. Configure each provider's Event, Answer, and Recording webhook URLs using the copyable URLs shown in the Admin Provider panel.
7. Register purchased/verified DID numbers and approve them for outbound calling — **all approved numbers are globally available to every active workspace user** (no individual assignments).
