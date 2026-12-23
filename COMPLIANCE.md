# Compliance & Recording Consent Guide

> **Legal Notice:** Ringly provides technical compliance enforcement controls, **not legal advice**. Obtain qualified legal approval in every jurisdiction where your team places or records calls before enabling live outbound calling.

---

## 1. Pre-Dial Checks (Fail-Closed)

If **any** check fails or cannot be verified, the backend rejects the call with an explicit explanation and never contacts the telephony provider:

1. **E.164 Normalization:** Every number is stored both as entered and normalized to E.164.
2. **Emergency Blocking:** `911`, `112`, `999`, `000`, `100`–`119`, `997`, `998` are strictly blocked. Ringly cannot place emergency calls.
3. **Premium-Rate Blocking:** Blocks common high-fraud prefixes (`+1900`, `+1976`, `+449`, `+61190`, `+971900`, `+49900`, `+900`).
4. **Verified Rate Check:** Destinations missing from the rate table are blocked as `UNKNOWN_RATE_BLOCKED`.
5. **Dual Geographic Permissions:** Allowed in **both** the caller ID's Ringly policy **and** the provider's account geo permissions.
6. **Workspace Suppression (Do Not Call):** Checked against normalized E.164. Survives contact archiving, deletion, editing, and CSV imports.
7. **Calling Hours:** Checked against the destination contact's local time zone (`Intl.DateTimeFormat`).
8. **Recently Contacted Warning / Cooldown:** Neutral notice when contacted within the Admin window (never exposes private rep notes). Optionally enforced as a hard cooldown.
9. **Rate & Spending Caps:** Calls/min/hour/day limits and atomic spending holds (`rate * maxDuration`).

---

## 2. Suppression List Governance

- **Adding:** Any active user can add a number immediately, or it is added automatically when logging the **`Asked not to call`** call outcome.
- **CSV Import Immunity:** Importing contacts containing suppressed numbers **never** removes or overrides active suppression entries.
- **Removing:** Restricted to `ADMIN`, requires a documented reason, writes an immutable audit log entry, and can **never** override entries marked `externalLegalBlock: true`.

---

## 3. Jurisdiction Recording Consent Matrix (Default Templates)

Policies are versioned per jurisdiction. Enabling recording globally **never** overrides a disabled or unknown jurisdiction policy.

| Jurisdiction | Default Method | Behavior | Legal Note |
|---|---|---|---|
| `US-ONE-PARTY` | `announcement_only` | Plays disclosure prior to recording | Confirm state-level rules if caller/callee travel |
| `US-TWO-PARTY` (CA, FL, IL, MA, WA, PA, MD, CT) | `dtmf_keypress` | Requires affirmative keypress (`1`) before recording starts; `2` refuses | Strict all-party consent |
| `CA` (Canada) | `verbal_logged` | Rep reads disclosure and explicitly logs verbal confirmation | PIPEDA / provincial review recommended |
| `GB` (UK) | `announcement_only` | Clear disclosure prior to recording | UK GDPR & TPS/CTPS screening required |
| `DE` (Germany) | `dtmf_keypress` | Express opt-in required; refusal blocks recording | GDPR / strict all-party consent |
| `AU` (Australia) | `announcement_only` | Disclosure prior to recording | Verify state listening devices acts |
| `IN` (India) | `disabled` | Disabled by default | Requires TRAI DLT / telecom & legal approval |
| `AE` (UAE) | `disabled` | Disabled by default | Requires TDRA VoIP licensing & legal approval |
| `DEFAULT` (Unknown) | `disabled` | Fail-closed: never records unknown jurisdictions | Protects against unverified markets |

---

## 4. Recording Lifecycle & Access Controls

- Recording playback **never** uses public URLs. Requesting playback (`GET /api/calls/:id/recording/access`) verifies ownership/Admin role, writes a `recording.accessed` audit entry, and issues a short-lived **120-second** signed playback grant token.
- Consent refusal (`consent_refuse` or refusing at reservation gate) prevents recording from starting or immediately stops an active recording and records timestamps + confirmer identity.
- Provider capability checks prevent claiming a recording is paused or stopped until confirmed (e.g., Plivo and Vonage disallow native pause in the Capability Registry).

---

## 5. Immutable Historical Snapshots

Deleting or editing a category, user, or contact never alters or cascades into historical call records or follow-ups. Historical records preserve snapshot values (`categoryNameSnapshot`, `userNameSnapshot`, `contactNameSnapshot`, `companyNameSnapshot`, `ownerNameSnapshot`) captured at creation time.

