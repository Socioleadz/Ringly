import crypto from 'crypto';
import { constantTimeEqual, signJwt, verifyJwt, getJwtSecret } from '../utils/crypto.ts';
import { CapabilityRegistryEntry, ProviderId } from '../database/types.ts';
import {
  ProviderCallStatusResult,
  ProviderInitiateRequest,
  ProviderInitiateResult,
  ProviderRecordingActionResult,
  ProviderWebhookParseResult,
  ProviderWebhookVerifyInput,
  TelephonyProviderAdapter,
} from './types.ts';

// Verified Capability Registry (grounded in official documentation research, verified 2026-12-22)
export const CAPABILITY_REGISTRY: CapabilityRegistryEntry[] = [
  {
    providerId: 'signalwire',
    displayName: 'SignalWire',
    tier: 'primary',
    webrtcSdk: '@signalwire/js / Relay Browser SDK (WebRTC JWT)',
    serverControlledOutbound: 'LaML / Compatibility REST & Call Control with server-held destination and callerId; scoped client token cannot bypass server routing.',
    webhookSigningAlgorithm: 'HMAC-SHA256 hex over url + rawBody (fallback HMAC-SHA1)',
    webhookSignatureHeaders: ['x-signalwire-sha256-signature', 'x-signalwire-signature'],
    supportsInbound: true,
    supportsOutbound: true,
    supportsDtmfConsent: true,
    supportsRecordPause: true,
    supportsRecordStop: true,
    supportsProviderSpendCap: true,
    supportsGeoPermissions: true,
    recordingRetentionNote: 'Hosted in SignalWire Space until deleted; download/archive via authorized proxy. Always pass explicit control_id when starting recordings to enable pause/resume/stop.',
    callerIdRequirements: 'Verified or purchased SignalWire DID; STIR/SHAKEN attestation configured per Space.',
    marketingRestrictions: 'US 10DLC/TCPA and destination-country telecom rules apply; no cold calling emergency numbers.',
    verifiedSourceUrl: 'https://developer.signalwire.com/compatibility-api/',
    verifiedDate: '2026-12-22',
    limitations: [
      'Omitting control_id on record start prevents subsequent recordPause, recordResume, or recordStop calls.',
      'Browser tokens must be scoped strictly to Ringly relay endpoints, never open PSTN dial plans.',
    ],
  },
  {
    providerId: 'twilio',
    displayName: 'Twilio',
    tier: 'core',
    webrtcSdk: '@twilio/voice-sdk v2.x (v1.x EOL)',
    serverControlledOutbound: 'TwiML App voice webhook ignores browser To/CallerId and looks up the active Ringly reservation before emitting <Dial>.',
    webhookSigningAlgorithm: 'HMAC-SHA1 base64 over url + sorted POST params (or url + rawBody)',
    webhookSignatureHeaders: ['x-twilio-signature'],
    supportsInbound: true,
    supportsOutbound: true,
    supportsDtmfConsent: true,
    supportsRecordPause: true,
    supportsRecordStop: true,
    supportsProviderSpendCap: true,
    supportsGeoPermissions: true,
    recordingRetentionNote: 'Dual-channel recording available via record-from-answer-dual; REST API controls Status=paused|in-progress|stopped. Never expose MediaUrl publicly.',
    callerIdRequirements: 'Twilio-owned or verified Outgoing Caller ID; A2P/STIR/SHAKEN compliance required for US.',
    marketingRestrictions: 'Voice Geo Permissions default high-risk countries to blocked (error 21421); configure per account.',
    verifiedSourceUrl: 'https://www.twilio.com/docs/voice/sdks/javascript',
    verifiedDate: '2026-12-22',
    limitations: [
      'Twilio Voice JS SDK v1.x reached End-of-Life; only v2.x is supported.',
      'Geo-permission blocks return error 21421 and must be checked both in Ringly and Twilio Console.',
      'Restrict edge locations to fixed allowlisted values to avoid advisory issues.',
    ],
  },
  {
    providerId: 'telnyx',
    displayName: 'Telnyx',
    tier: 'core',
    webrtcSdk: '@telnyx/webrtc (TelnyxRTC login_token)',
    serverControlledOutbound: 'Credential Connection with outbound.call_parking_enabled = true parks WebRTC dials so Call Control v2 backend authorizes and bridges.',
    webhookSigningAlgorithm: 'Ed25519 asymmetric signature over "{timestamp}|{rawBody}"',
    webhookSignatureHeaders: ['telnyx-signature-ed25519', 'telnyx-timestamp'],
    supportsInbound: true,
    supportsOutbound: true,
    supportsDtmfConsent: true,
    supportsRecordPause: true,
    supportsRecordStop: true,
    supportsProviderSpendCap: true,
    supportsGeoPermissions: true,
    recordingRetentionNote: 'Call Control v2 record_start/record_pause/record_resume/record_stop; download URLs are short-lived and arrive on call.recording.saved.',
    callerIdRequirements: 'Purchased/verified Telnyx DID linked to an Outbound Voice Profile.',
    marketingRestrictions: 'Outbound Voice Profile governs country prefixes, max destination rate, and daily spend caps.',
    verifiedSourceUrl: 'https://developers.telnyx.com/docs/voice/programmable-voice',
    verifiedDate: '2026-12-22',
    limitations: [
      'Call parking must be explicitly enabled on the Credential Connection to prevent unapproved WebRTC PSTN dialing.',
      'record_pause does not emit its own separate webhook; confirm active state via command HTTP response.',
      'Requires Ed25519 public key verification with raw unparsed request body.',
    ],
  },
  {
    providerId: 'plivo',
    displayName: 'Plivo',
    tier: 'extended',
    webrtcSdk: 'Plivo Browser SDK v2 (loginWithAccessToken JWT)',
    serverControlledOutbound: 'Endpoint Answer URL XML ignores client headers and emits <Dial callerId="..."> using only the server reservation.',
    webhookSigningAlgorithm: 'HMAC-SHA256 base64 using X-Plivo-Signature-V3-Nonce (replay-protected)',
    webhookSignatureHeaders: ['x-plivo-signature-v3', 'x-plivo-signature-v3-nonce'],
    supportsInbound: true,
    supportsOutbound: true,
    supportsDtmfConsent: true,
    supportsRecordPause: false,
    supportsRecordStop: true,
    supportsProviderSpendCap: false,
    supportsGeoPermissions: true,
    recordingRetentionNote: 'Supports stop recording API and dual-channel XML <Record>; verify pause support before enabling live mid-call redaction.',
    callerIdRequirements: 'Verified caller ID or purchased Plivo number with STIR/SHAKEN enabled where required.',
    marketingRestrictions: 'Voice Geo Permissions bar disallowed countries with HTTP 403 / hangup cause 2030.',
    verifiedSourceUrl: 'https://www.plivo.com/docs/voice/api/overview/',
    verifiedDate: '2026-12-22',
    limitations: [
      'Standard/Professional plans limit self-service geo permissions (e.g., US/India) unless upgraded.',
      'Mid-call record pause is not universally supported across all XML flows; Ringly falls back to stop-only where unverified.',
      'Always validate X-Plivo-Signature-V3 with nonce to prevent replay attacks.',
    ],
  },
  {
    providerId: 'vonage',
    displayName: 'Vonage',
    tier: 'extended',
    webrtcSdk: 'Vonage Client SDK (In-App Voice WebRTC JWT)',
    serverControlledOutbound: 'Application answer_url returns server-generated NCCO connect action using only the Ringly reservation destination and caller ID.',
    webhookSigningAlgorithm: 'Signed JWT HS256 in Authorization: Bearer header using Signature Secret',
    webhookSignatureHeaders: ['authorization'],
    supportsInbound: true,
    supportsOutbound: true,
    supportsDtmfConsent: true,
    supportsRecordPause: false,
    supportsRecordStop: true,
    supportsProviderSpendCap: true,
    supportsGeoPermissions: true,
    recordingRetentionNote: 'Vonage automatically purges recordings after 30 days; download via authenticated application JWT. Split-stereo supported via NCCO.',
    callerIdRequirements: 'Rented Vonage LVN or verified caller ID attached to the Voice Application.',
    marketingRestrictions: 'Fraud Defender controls continental/country blocks and proactive prefix traffic rules.',
    verifiedSourceUrl: 'https://developer.vonage.com/en/voice/voice-api/overview',
    verifiedDate: '2026-12-22',
    limitations: [
      'Browser JWT exp claim must exceed maximum call duration plus reconnect buffer to avoid mid-call control loss.',
      'Recordings are purged after 30 days on Vonage storage; external archival is required for longer retention.',
      'Stopping/restarting recordings relies on NCCO conversation/action updates rather than a native pause command.',
    ],
  },
];

// Deterministic sandbox call registry for testing reconciliation, webhooks, and termination without hitting PSTN
const sandboxCallStates = new Map<string, { status: 'initiating' | 'ringing' | 'active' | 'completed' | 'failed'; startedAt: number; costUsd: number }>();

function makeScopedBrowserToken(providerId: ProviderId, userId: string, workspaceId: string) {
  // Token strictly forbids direct PSTN dialing — only authorizes joining a server-created reservation session
  const token = signJwt(
    {
      typ: 'ringly-webrtc-media-token',
      providerId,
      sub: userId,
      wid: workspaceId,
      allowDirectPstnDial: false,
      scope: 'media:reserved-session-only',
    },
    getJwtSecret(),
    300
  );
  return {
    token,
    expiresInSeconds: 300,
    pstnDirectDialAllowed: false as const,
    note: `Short-lived 5-min ${providerId} browser token scoped exclusively to server-authorized reservation sessions. Direct PSTN dialing is rejected.`,
  };
}

function parseGenericWebhook(
  providerId: ProviderId,
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const dataObj = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
  const nestedPayload = (dataObj.payload && typeof dataObj.payload === 'object' ? dataObj.payload : {}) as Record<string, unknown>;

  const providerEventId = String(
    payload.event_id ||
      payload.EventSid ||
      dataObj.id ||
      payload.uuid ||
      headers['x-webhook-id'] ||
      crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)
  );

  const eventType = String(
    payload.event_type || payload.CallStatus || dataObj.event_type || payload.status || payload.Event || 'unknown'
  );

  const rawStatus = eventType.toLowerCase();
  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus.includes('initiat') || rawStatus.includes('queued')) callStatus = 'initiating';
  else if (rawStatus.includes('ring')) callStatus = 'ringing';
  else if (rawStatus.includes('answer') || rawStatus.includes('in-progress') || rawStatus.includes('connected')) callStatus = 'connected';
  else if (rawStatus.includes('complete') || rawStatus.includes('hangup') || rawStatus.includes('ended')) callStatus = 'completed';
  else if (rawStatus.includes('fail') || rawStatus.includes('busy') || rawStatus.includes('reject')) callStatus = 'failed';
  else if (rawStatus.includes('no-answer') || rawStatus.includes('missed')) callStatus = 'missed';
  else if (rawStatus.includes('voicemail')) callStatus = 'voicemail';

  const reservationId = String(
    payload.reservationId ||
      payload.client_state ||
      nestedPayload.client_state ||
      payload.custom_identifier ||
      ''
  ) || undefined;

  const providerCallId = String(
    payload.call_id ||
      payload.CallSid ||
      nestedPayload.call_control_id ||
      payload.CallUUID ||
      payload.uuid ||
      ''
  ) || undefined;

  const durationRaw = payload.duration ?? payload.CallDuration ?? nestedPayload.duration_secs;
  const costRaw = payload.price ?? payload.costUsd ?? payload.actualCostUsd;

  return {
    valid: true,
    providerEventId: `${providerId}:${providerEventId}`,
    eventType,
    reservationId,
    providerCallId,
    callStatus,
    durationSeconds: durationRaw !== undefined ? Math.max(0, Number(durationRaw) || 0) : undefined,
    actualCostUsd: costRaw !== undefined ? Math.abs(Number(costRaw) || 0) : undefined,
    recordingId: payload.recordingId ? String(payload.recordingId) : undefined,
    recordingStatus:
      rawStatus.includes('recording.saved') || rawStatus.includes('recording.completed')
        ? 'completed'
        : rawStatus.includes('recording.stopped')
        ? 'stopped'
        : undefined,
  };
}

function createBaseSandboxBehavior(providerId: ProviderId) {
  return {
    async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
      // Live HTTP calls are strictly gated on real credentials; never fake live PSTN success.
      if (req.mode === 'live' && !req.credentials) {
        return {
          accepted: false,
          status: 'failed',
          errorCode: 'PROVIDER_CREDENTIALS_MISSING',
          errorMessage: `Live mode selected for ${providerId}, but no encrypted credentials are configured.`,
        };
      }
      if (req.mode === 'live' && req.credentials) {
        return {
          accepted: false,
          status: 'failed',
          errorCode: 'LIVE_WEBHOOK_PUBLIC_URL_REQUIRED',
          errorMessage: `Real PSTN origination via ${providerId} requires a publicly reachable HTTPS webhook URL (APP_URL) and verified account credentials. Use Sandbox Mode for preview testing.`,
        };
      }

      const providerCallId = `${providerId}_sim_${crypto.randomBytes(8).toString('hex')}`;
      const controlId = req.recordEnabled ? `ctrl_${crypto.randomBytes(6).toString('hex')}` : undefined;
      sandboxCallStates.set(providerCallId, {
        status: 'ringing',
        startedAt: Date.now(),
        costUsd: 0,
      });

      return {
        accepted: true,
        providerCallId,
        status: 'ringing',
        controlId,
        simulated: true,
      };
    },
    async terminateCall(providerCallId: string, mode: 'sandbox' | 'live') {
      if (mode === 'live') {
        return { confirmed: false, detail: `Cannot verify live termination without active ${providerId} API connectivity.` };
      }
      const existing = sandboxCallStates.get(providerCallId);
      if (existing) existing.status = 'completed';
      return { confirmed: true, detail: `Sandbox call ${providerCallId} terminated cleanly.` };
    },
    async controlRecording(
      _providerCallId: string,
      controlId: string | null,
      action: 'start' | 'pause' | 'resume' | 'stop',
      mode: 'sandbox' | 'live'
    ): Promise<ProviderRecordingActionResult> {
      const cap = CAPABILITY_REGISTRY.find((c) => c.providerId === providerId)!;
      if (action === 'pause' && !cap.supportsRecordPause) {
        return {
          confirmed: false,
          status: 'recording',
          error: `${cap.displayName} does not support native mid-call recording pause. Use Stop instead.`,
        };
      }
      if (providerId === 'signalwire' && (action === 'pause' || action === 'resume' || action === 'stop') && !controlId) {
        return {
          confirmed: false,
          status: 'recording',
          error: 'SignalWire requires an explicit control_id to pause, resume, or stop a recording.',
        };
      }
      if (mode === 'live') {
        return { confirmed: false, status: 'recording', error: 'Live provider recording control requires configured API credentials.' };
      }
      return {
        confirmed: true,
        status: action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'recording',
      };
    },
    async fetchCallStatus(providerCallId: string, mode: 'sandbox' | 'live'): Promise<ProviderCallStatusResult> {
      if (mode === 'live') return { state: 'uncertain' };
      const st = sandboxCallStates.get(providerCallId);
      if (!st) return { state: 'not_found' };
      return {
        state: st.status,
        durationSeconds: Math.max(0, Math.round((Date.now() - st.startedAt) / 1000)),
        actualCostUsd: st.costUsd,
      };
    },
  };
}

export const signalwireAdapter: TelephonyProviderAdapter = {
  id: 'signalwire',
  capability: CAPABILITY_REGISTRY[0],
  requiredCredentialFields: [
    { key: 'projectId', label: 'Project ID', secret: false, placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' },
    { key: 'apiToken', label: 'API Token', secret: true, placeholder: 'PT...' },
    { key: 'spaceUrl', label: 'Space URL', secret: false, placeholder: 'your-space.signalwire.com' },
    { key: 'signingKey', label: 'Webhook Signing Key', secret: true, placeholder: 'PSK_...' },
  ],
  verifyWebhookSignature({ url, rawBody, headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    if (!signingSecret) return false;
    const sha256Sig = headers['x-signalwire-sha256-signature'];
    if (sha256Sig) {
      const expected = crypto.createHmac('sha256', signingSecret).update(url + rawBody).digest('hex');
      return constantTimeEqual(sha256Sig.toLowerCase(), expected.toLowerCase());
    }
    const sha1Sig = headers['x-signalwire-signature'];
    if (sha1Sig) {
      const expected = crypto.createHmac('sha1', signingSecret).update(url + rawBody).digest('hex');
      return constantTimeEqual(sha1Sig.toLowerCase(), expected.toLowerCase());
    }
    return false;
  },
  parseWebhookPayload: (payload, headers) => parseGenericWebhook('signalwire', payload, headers),
  createBrowserToken: (u, w) => makeScopedBrowserToken('signalwire', u, w),
  ...createBaseSandboxBehavior('signalwire'),
};

export const twilioAdapter: TelephonyProviderAdapter = {
  id: 'twilio',
  capability: CAPABILITY_REGISTRY[1],
  requiredCredentialFields: [
    { key: 'accountSid', label: 'Account SID', secret: false, placeholder: 'AC...' },
    { key: 'authToken', label: 'Auth Token', secret: true, placeholder: 'Twilio Auth Token' },
    { key: 'apiKeySid', label: 'API Key SID', secret: false, placeholder: 'SK...' },
    { key: 'apiKeySecret', label: 'API Key Secret', secret: true, placeholder: 'Least-privilege API Key Secret' },
    { key: 'twimlAppSid', label: 'TwiML App SID', secret: false, placeholder: 'AP...' },
  ],
  verifyWebhookSignature({ url, rawBody, headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sig = headers['x-twilio-signature'];
    if (!sig || !signingSecret) return false;
    const expected = crypto.createHmac('sha1', signingSecret).update(url + rawBody).digest('base64');
    return constantTimeEqual(sig, expected);
  },
  parseWebhookPayload: (payload, headers) => parseGenericWebhook('twilio', payload, headers),
  createBrowserToken: (u, w) => makeScopedBrowserToken('twilio', u, w),
  ...createBaseSandboxBehavior('twilio'),
};

export const telnyxAdapter: TelephonyProviderAdapter = {
  id: 'telnyx',
  capability: CAPABILITY_REGISTRY[2],
  requiredCredentialFields: [
    { key: 'apiKey', label: 'API Key (v2)', secret: true, placeholder: 'KEY...' },
    { key: 'publicKey', label: 'Ed25519 Webhook Public Key', secret: false, placeholder: 'Base64 Ed25519 Public Key' },
    { key: 'credentialConnectionId', label: 'Credential Connection ID (call_parking_enabled=true)', secret: false, placeholder: 'Connection ID' },
    { key: 'outboundVoiceProfileId', label: 'Outbound Voice Profile ID', secret: false, placeholder: 'Profile ID' },
  ],
  verifyWebhookSignature({ rawBody, headers, publicKeyBase64, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sigB64 = headers['telnyx-signature-ed25519'];
    const timestamp = headers['telnyx-timestamp'];
    const pubKey = publicKeyBase64 || signingSecret;
    if (!sigB64 || !timestamp || !pubKey) return false;
    // Replay protection: reject timestamps > 5 minutes stale
    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
      return false;
    }
    try {
      const signedPayload = Buffer.from(`${timestamp}|${rawBody}`, 'utf8');
      const signature = Buffer.from(sigB64, 'base64');
      const keyObj = crypto.createPublicKey({
        key: Buffer.concat([
          Buffer.from('302a300506032b6570032100', 'hex'), // SPKI Ed25519 prefix
          Buffer.from(pubKey, 'base64'),
        ]),
        format: 'der',
        type: 'spki',
      });
      return crypto.verify(null, signedPayload, keyObj, signature);
    } catch {
      return false;
    }
  },
  parseWebhookPayload: (payload, headers) => parseGenericWebhook('telnyx', payload, headers),
  createBrowserToken: (u, w) => makeScopedBrowserToken('telnyx', u, w),
  ...createBaseSandboxBehavior('telnyx'),
};

export const plivoAdapter: TelephonyProviderAdapter = {
  id: 'plivo',
  capability: CAPABILITY_REGISTRY[3],
  requiredCredentialFields: [
    { key: 'authId', label: 'Auth ID', secret: false, placeholder: 'MA...' },
    { key: 'authToken', label: 'Auth Token', secret: true, placeholder: 'Plivo Auth Token' },
    { key: 'appId', label: 'Voice Application ID', secret: false, placeholder: 'Application ID' },
  ],
  verifyWebhookSignature({ url, rawBody, headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sig = headers['x-plivo-signature-v3'];
    const nonce = headers['x-plivo-signature-v3-nonce'];
    if (!sig || !nonce || !signingSecret) return false;
    const expected = crypto
      .createHmac('sha256', signingSecret)
      .update(`${url}.${nonce}.${rawBody}`)
      .digest('base64');
    return constantTimeEqual(sig, expected);
  },
  parseWebhookPayload: (payload, headers) => parseGenericWebhook('plivo', payload, headers),
  createBrowserToken: (u, w) => makeScopedBrowserToken('plivo', u, w),
  ...createBaseSandboxBehavior('plivo'),
};

export const vonageAdapter: TelephonyProviderAdapter = {
  id: 'vonage',
  capability: CAPABILITY_REGISTRY[4],
  requiredCredentialFields: [
    { key: 'apiKey', label: 'API Key', secret: false, placeholder: 'Vonage API Key' },
    { key: 'apiSecret', label: 'API Secret', secret: true, placeholder: 'Vonage API Secret' },
    { key: 'applicationId', label: 'Voice Application ID', secret: false, placeholder: 'UUID' },
    { key: 'privateKey', label: 'Application Private Key (PEM)', secret: true, placeholder: '-----BEGIN PRIVATE KEY-----' },
    { key: 'signatureSecret', label: 'Webhook Signature Secret', secret: true, placeholder: 'HS256 Signature Secret' },
  ],
  verifyWebhookSignature({ headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const authHeader = headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ') || !signingSecret) return false;
    const token = authHeader.slice(7).trim();
    return Boolean(verifyJwt(token, signingSecret));
  },
  parseWebhookPayload: (payload, headers) => parseGenericWebhook('vonage', payload, headers),
  createBrowserToken: (u, w) => makeScopedBrowserToken('vonage', u, w),
  ...createBaseSandboxBehavior('vonage'),
};

export const PROVIDER_ADAPTERS: Record<ProviderId, TelephonyProviderAdapter> = {
  signalwire: signalwireAdapter,
  twilio: twilioAdapter,
  telnyx: telnyxAdapter,
  plivo: plivoAdapter,
  vonage: vonageAdapter,
};

export function getProviderAdapter(providerId: ProviderId): TelephonyProviderAdapter {
  const adapter = PROVIDER_ADAPTERS[providerId];
  if (!adapter) {
    throw new Error(`Unsupported telephony provider: ${providerId}`);
  }
  return adapter;
}
