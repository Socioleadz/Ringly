# Telephony Provider Research & Configuration Guide

Ringly supports **five** browser-calling (WebRTC) telephony providers simultaneously behind one thin `TelephonyProviderAdapter` interface (`server/providers/types.ts`). Every detail below was verified against current official provider documentation before writing the adapter.

| Provider | Role in Ringly | WebRTC Browser SDK | Webhook Signing | Record Pause | Record Stop | Provider Spend Cap | Geo Permissions |
|---|---|---|---|---|---|---|---|
| **SignalWire** | Primary | `@signalwire/js` / Relay Browser SDK | HMAC-SHA256 hex (`url + rawBody`) | Yes (requires `control_id`) | Yes (`control_id`) | Yes | Yes |
| **Twilio** | Core | `@twilio/voice-sdk` v2.x | HMAC-SHA1 base64 (`X-Twilio-Signature`) | Yes (REST API) | Yes (REST API) | Yes | Yes (Error `21421`) |
| **Telnyx** | Core | `@telnyx/webrtc` (`login_token`) | Ed25519 (`{timestamp}\|{rawBody}`) | Yes (Call Control v2) | Yes (Call Control v2) | Yes (Outbound Voice Profile) | Yes |
| **Plivo** | Extended (#4) | Plivo Browser SDK v2 (JWT) | HMAC-SHA256 + Nonce (`X-Plivo-Signature-V3`) | No (use Stop) | Yes (REST API) | App-side only | Yes (Cause `2030`) |
| **Vonage** | Extended (#5) | Vonage Client SDK (In-App Voice JWT) | Signed JWT HS256 (`Authorization: Bearer`) | No (NCCO control) | Yes | Yes (Fraud Defender / Credit) | Yes (Fraud Defender) |

> **Why Plivo and Vonage were added:** Both provide production WebRTC browser SDKs, server-controlled XML/NCCO outbound routing, cryptographic webhook signing, and international coverage — giving Ringly strong carrier redundancy beyond the core three providers without introducing unsupported or unverified hacks.

---

## 1. SignalWire (Primary)

- **Official Docs:** https://developer.signalwire.com/compatibility-api/
- **Required Credentials (AES-256-GCM encrypted at rest):**
  - `projectId`, `apiToken`, `spaceUrl`, `signingKey`
- **Webhook Endpoint:** `POST /api/webhooks/signalwire`
- **Webhook Signature Verification:**
  - Primary header: `X-Signalwire-SHA256-Signature` (HMAC-SHA256 hex)
  - Fallback header: `X-Signalwire-Signature` (HMAC-SHA1 hex)
  - Signed message: exact target URL + raw unparsed request body (`url + rawBody`)
- **Server-Controlled Outbound:**
  - Issue short-lived scoped WebRTC client tokens incapable of arbitrary PSTN dialing.
  - Originate or route PSTN legs via server-side Compatibility/Calling API using only the `callerIdE164` and `destinationE164` stored on the active Ringly reservation.
- **Recording Controls & Limitations:**
  - **Critical:** Always pass an explicit `control_id` when starting recording (`client.calling.record({ call_id, control_id })`). Without it, SignalWire cannot target that recording for `record_pause`, `record_resume`, or `record_stop`.
  - Hosted recordings must be retrieved via server-authenticated proxy (never expose public Space media URLs).

---

## 2. Twilio

- **Official Docs:** https://www.twilio.com/docs/voice/sdks/javascript
- **Required Credentials:**
  - `accountSid`, `authToken`, `apiKeySid` (least-privilege), `apiKeySecret`, `twimlAppSid`
- **Webhook Endpoint:** `POST /api/webhooks/twilio`
- **Webhook Signature Verification:**
  - Header: `X-Twilio-Signature` (HMAC-SHA1 base64 over URL + body/sorted POST params)
- **Server-Controlled Outbound:**
  - When `@twilio/voice-sdk` calls `device.connect()`, Twilio hits your TwiML App webhook. Ringly **ignores** client-supplied `To` / `CallerId` and emits `<Dial callerId="...">` strictly from the active server reservation.
- **Recording Controls & Limitations:**
  - Supports dual-channel recording (`record-from-answer-dual`).
  - Mid-call pause/resume/stop uses REST API: `POST /v2010/Accounts/{AccountSid}/Calls/{CallSid}/Recordings/{RecordingSid}.json` with `Status=paused|in-progress|stopped`.
  - **Important:** Twilio Voice JS SDK v1.x is End-of-Life — always use v2.x and restrict `edge` locations to fixed allowlisted values.
  - Geo Permissions default high-risk destinations to blocked (returns error **`21421`**).

---

## 3. Telnyx

- **Official Docs:** https://developers.telnyx.com/docs/voice/programmable-voice
- **Required Credentials:**
  - `apiKey` (v2), `publicKey` (Ed25519 webhook verification key), `credentialConnectionId`, `outboundVoiceProfileId`
- **Webhook Endpoint:** `POST /api/webhooks/telnyx`
- **Webhook Signature Verification:**
  - Headers: `telnyx-signature-ed25519` (base64), `telnyx-timestamp` (Unix seconds)
  - Signed payload: `{timestamp}|{rawBody}` verified with Ed25519 public key
  - Ringly enforces **300-second replay protection** on `telnyx-timestamp`.
- **Server-Controlled Outbound:**
  - Enable `outbound.call_parking_enabled = true` on the Credential Connection so WebRTC calls from `@telnyx/webrtc` park instead of dialing directly out to PSTN. The backend Call Control v2 webhook verifies the reservation and bridges/dials.
  - Attach an **Outbound Voice Profile** to enforce provider-side destination prefixes, max rates, and daily spend limits.
- **Recording Controls & Limitations:**
  - Call Control v2 actions: `record_start`, `record_pause`, `record_resume`, `record_stop`.
  - Note: `record_pause` does **not** emit a separate webhook event; rely on the HTTP command confirmation. Recording download URLs on `call.recording.saved` are short-lived.

---

## 4. Plivo (Added #4)

- **Official Docs:** https://www.plivo.com/docs/voice/api/overview/
- **Required Credentials:**
  - `authId`, `authToken`, `appId`
- **Webhook Endpoint:** `POST /api/webhooks/plivo`
- **Webhook Signature Verification:**
  - Headers: `X-Plivo-Signature-V3`, `X-Plivo-Signature-V3-Nonce` (HMAC-SHA256 base64, replay-protected nonce)
- **Server-Controlled Outbound:**
  - Plivo Browser SDK v2 authenticates using `loginWithAccessToken` (JWT). Answer URL XML ignores arbitrary SIP headers and emits `<Dial>` from the Ringly reservation.
- **Recording Controls & Limitations:**
  - Supports stopping recordings via REST API and XML `<Record>`.
  - **Limitation:** Native mid-call recording *pause* is not universally guaranteed across all XML flows — Ringly's capability registry marks `supportsRecordPause: false` so reps are directed to **Stop** instead of assuming a pause worked.
  - **Limitation:** Standard/Professional plans restrict self-service Voice Geo Permissions (e.g., US/India) unless upgraded. Blocked countries return HTTP `403` / hangup cause **`2030`** (`Destination Country Barred`).

---

## 5. Vonage (Added #5)

- **Official Docs:** https://developer.vonage.com/en/voice/voice-api/overview
- **Required Credentials:**
  - `apiKey`, `apiSecret`, `applicationId`, `privateKey` (PEM), `signatureSecret` (HS256 webhook secret)
- **Webhook Endpoint:** `POST /api/webhooks/vonage`
- **Webhook Signature Verification:**
  - Header: `Authorization: Bearer <JWT>` signed with account Signature Secret (HS256).
- **Server-Controlled Outbound:**
  - Voice Application `answer_url` emits a server-generated NCCO `connect` action using strictly the reservation's destination and caller ID.
- **Recording Controls & Limitations:**
  - Supports mono and split-stereo NCCO `record` actions with `endOnSilence` / `endOnKey`.
  - **Limitation (30-Day Purge):** Vonage automatically deletes stored recordings after **30 days**; archive long-term recordings to private storage via authenticated JWT download.
  - **Limitation (JWT Lifetime):** For long-duration calls, the browser Client SDK JWT `exp` claim must exceed maximum call duration plus reconnect buffer to avoid losing mid-call controls on WebSocket reconnect.
  - **Limitation (Pause):** Uses NCCO action updates rather than a standalone pause command (`supportsRecordPause: false`).
  - Fraud Defender manages country blocks and proactive prefix traffic rules.

---

## Provider Setup Checklist (Per Account)

1. Create least-privilege API credentials (avoid root master keys where sub-keys exist).
2. Configure **provider-side** geographic permissions matching Ringly's allowed countries.
3. Configure **provider-side** daily/monthly spending limits and fraud alerts as an independent defense layer.
4. Set webhook URLs to `https://<your-public-domain>/api/webhooks/<provider>` (HTTPS required).
5. Enter credentials in **Ringly → Providers** (`/providers`, encrypted at rest via `AES-256-GCM`).
6. Register purchased/verified DID numbers, assign users or shared pool, and explicitly approve each number for outbound calling.
