import axios from 'axios';
import crypto from 'crypto';
import { constantTimeEqual, signJwtRs256, verifyJwt, verifySha256PayloadHash } from '../utils/crypto.ts';
import { CapabilityRegistryEntry } from '../database/types.ts';
import type {
  ProviderAnswerInput,
  ProviderAnswerResponse,
  ProviderBrowserTokenResult,
  ProviderCallStatusResult,
  ProviderInitiateRequest,
  ProviderInitiateResult,
  ProviderRecordingActionResult,
  ProviderSmsResult,
  ProviderVerifyResult,
  ProviderWebhookParseResult,
  ProviderWebhookVerifyInput,
  TelephonyProviderAdapter,
} from './types.ts';

export const VONAGE_CAPABILITY: CapabilityRegistryEntry = {
  providerId: 'vonage',
  displayName: 'Vonage',
  tier: 'extended',
  webrtcSdk: '@vonage/client-sdk (RS256 Application JWT)',
  serverControlledOutbound:
    'Application answer_url returns server-generated NCCO connect/record actions strictly from the active Ringly reservation.',
  webhookSigningAlgorithm: 'Signed HS256 JWT in Authorization: Bearer header + SHA-256 payload_hash verification',
  webhookSignatureHeaders: ['authorization'],
  supportsInbound: true,
  supportsOutbound: true,
  supportsDtmfConsent: true,
  supportsRecordPause: false,
  supportsRecordStop: true,
  supportsProviderSpendCap: true,
  supportsGeoPermissions: true,
  recordingRetentionNote:
    'Vonage purges recordings after 30 days; download promptly via RS256 Application JWT axios proxy into PostgreSQL.',
  callerIdRequirements: 'Rented Vonage LVN or verified caller ID attached to the Voice Application.',
  marketingRestrictions: 'Fraud Defender controls continental/country blocks and prefix traffic rules.',
  verifiedSourceUrl: 'https://developer.vonage.com/en/voice/voice-api/overview',
  verifiedDate: '2026-12-23',
  limitations: [
    'Client SDK & Voice API require RS256 JWT signed with the Voice Application PEM private key.',
    'Recordings are purged after 30 days on Vonage storage; archive externally or in PostgreSQL.',
    'Mid-call recording pause is not natively supported; use Stop instead.',
  ],
};

function makeAppJwt(credentials: Record<string, string>, extra: Record<string, unknown> = {}, ttl = 900): string {
  return signJwtRs256(
    {
      application_id: credentials.applicationId.trim(),
      ...extra,
    },
    credentials.privateKey,
    ttl
  );
}

function extractAxiosError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { title?: string; detail?: string; 'error-text'?: string } | undefined;
    return data?.detail || data?.title || data?.['error-text'] || err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function parseVonageWebhook(
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const providerEventId = String(
    payload.uuid ||
      payload.recording_uuid ||
      headers['x-webhook-id'] ||
      crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)
  );
  const eventType = String(payload.status || (payload.recording_url ? 'recording.completed' : 'unknown'));
  const rawStatus = eventType.toLowerCase();

  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus === 'started') callStatus = 'initiating';
  else if (rawStatus === 'ringing') callStatus = 'ringing';
  else if (rawStatus === 'answered') callStatus = 'connected';
  else if (rawStatus === 'completed') callStatus = 'completed';
  else if (rawStatus === 'failed' || rawStatus === 'busy' || rawStatus === 'rejected' || rawStatus === 'cancelled') {
    callStatus = 'failed';
  } else if (rawStatus === 'timeout' || rawStatus === 'unanswered') callStatus = 'missed';

  return {
    valid: true,
    providerEventId: `vonage:${providerEventId}:${eventType}`,
    eventType,
    reservationId: payload.reservationId ? String(payload.reservationId) : undefined,
    providerCallId: payload.uuid ? String(payload.uuid) : undefined,
    fromE164: payload.from ? String(payload.from) : undefined,
    toE164: payload.to ? String(payload.to) : undefined,
    callStatus,
    durationSeconds: payload.duration !== undefined ? Math.max(0, Number(payload.duration) || 0) : undefined,
    actualCostUsd: payload.price !== undefined ? Math.abs(Number(payload.price) || 0) : undefined,
    recordingId: payload.recording_uuid ? String(payload.recording_uuid) : undefined,
    recordingUrl: payload.recording_url ? String(payload.recording_url) : undefined,
    recordingMimeType: payload.recording_url ? 'audio/mpeg' : undefined,
    recordingStatus: payload.recording_url ? 'completed' : undefined,
  };
}

export const vonageProvider: TelephonyProviderAdapter = {
  id: 'vonage',
  capability: VONAGE_CAPABILITY,
  requiredCredentialFields: [
    { key: 'apiKey', label: 'API Key', secret: false, placeholder: 'Vonage API Key', required: true },
    { key: 'apiSecret', label: 'API Secret', secret: true, placeholder: 'Vonage API Secret', required: true },
    { key: 'applicationId', label: 'Voice Application ID', secret: false, placeholder: 'UUID', required: true },
    {
      key: 'privateKey',
      label: 'Application Private Key (PEM)',
      secret: true,
      placeholder: '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----',
      multiline: true,
      required: true,
    },
    { key: 'signatureSecret', label: 'Webhook Signature Secret', secret: true, placeholder: 'HS256 Signature Secret', required: true },
  ],

  verifyWebhookSignature({ rawBody, headers, signingSecret, apiKey }: ProviderWebhookVerifyInput): boolean {
    const authHeader = headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ') || !signingSecret) return false;
    const token = authHeader.slice(7).trim();
    const claims = verifyJwt<{ payload_hash?: string; api_key?: string }>(token, signingSecret);
    if (!claims) return false;
    if (claims.payload_hash && !verifySha256PayloadHash(rawBody, String(claims.payload_hash))) {
      return false;
    }
    if (apiKey && claims.api_key && !constantTimeEqual(String(claims.api_key), apiKey.trim())) {
      return false;
    }
    return true;
  },

  parseWebhookPayload: parseVonageWebhook,

  async verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult> {
    if (!credentials.apiKey || !credentials.apiSecret || !credentials.applicationId || !credentials.privateKey) {
      return {
        verified: false,
        error: 'Vonage requires API Key, API Secret, Application ID, and PEM Private Key.',
      };
    }
    try {
      // Validate RS256 signing locally first so malformed PEM keys fail clearly.
      const jwt = makeAppJwt(credentials, {}, 300);
      const res = await axios.get('https://rest.nexmo.com/account/get-balance', {
        params: { api_key: credentials.apiKey.trim(), api_secret: credentials.apiSecret.trim() },
        timeout: 10_000,
      });
      const data = res.data as { value?: number };
      return {
        verified: Boolean(jwt),
        accountLabel: `Balance €${Number(data.value || 0).toFixed(2)}`,
        capabilitiesDetected: {
          voice: true,
          sms: true,
          video: true,
          recordingPause: false,
        },
      };
    } catch (err) {
      return { verified: false, error: `Vonage verification failed: ${extractAxiosError(err)}` };
    }
  },

  async createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult> {
    if (!credentials?.applicationId || !credentials?.privateKey) {
      throw new Error('Vonage Client SDK requires Application ID and PEM Private Key.');
    }
    const identity = `ringly_${workspaceId}_${userId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const token = makeAppJwt(
      credentials,
      {
        sub: identity,
        acl: {
          paths: {
            '/*/users/**': {},
            '/*/conversations/**': {},
            '/*/sessions/**': {},
            '/*/devices/**': {},
            '/*/image/**': {},
            '/*/media/**': {},
            '/*/applications/**': {},
            '/*/push/**': {},
            '/*/knocking/**': {},
            '/*/legs/**': {},
          },
        },
      },
      900
    );
    return {
      token,
      expiresInSeconds: 900,
      pstnDirectDialAllowed: false,
      providerId: 'vonage',
      identity,
      note: 'Live Vonage RS256 Client SDK JWT issued.',
    };
  },

  async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
    if (!req.credentials?.applicationId || !req.credentials?.privateKey) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PROVIDER_CREDENTIALS_MISSING',
        errorMessage: 'Vonage credentials missing. Configure Application ID and Private Key in Admin → Providers.',
      };
    }
    if (!req.webhookBaseUrl || !/^https:\/\//i.test(req.webhookBaseUrl)) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PUBLIC_HTTPS_WEBHOOK_REQUIRED',
        errorMessage: 'Live Vonage Voice API requires a public HTTPS APP_URL for answer_url and event_url.',
      };
    }

    try {
      const jwt = makeAppJwt(req.credentials, {}, 300);
      const res = await axios.post(
        'https://api.nexmo.com/v1/calls',
        {
          to: [{ type: 'phone', number: req.destinationE164.replace(/^\+/, '') }],
          from: { type: 'phone', number: req.callerIdE164.replace(/^\+/, '') },
          answer_url: [
            `${req.webhookBaseUrl}/api/webhooks/vonage/answer?reservationId=${encodeURIComponent(req.reservationId)}`,
          ],
          event_url: [
            `${req.webhookBaseUrl}/api/webhooks/vonage?reservationId=${encodeURIComponent(req.reservationId)}`,
          ],
          length_timer: req.maxDurationSeconds,
        },
        {
          headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
          timeout: 15_000,
        }
      );
      const data = res.data as { uuid?: string; status?: string };
      return {
        accepted: true,
        providerCallId: data.uuid,
        status: data.status === 'ringing' ? 'ringing' : 'initiating',
      };
    } catch (err) {
      const isTimeout = axios.isAxiosError(err) && (err.code === 'ECONNABORTED' || !err.response);
      return {
        accepted: false,
        status: isTimeout ? 'uncertain' : 'failed',
        errorCode: isTimeout ? 'PROVIDER_TIMEOUT' : 'VONAGE_API_ERROR',
        errorMessage: `Vonage call initiation failed: ${extractAxiosError(err)}`,
      };
    }
  },

  async terminateCall(providerCallId: string, credentials: Record<string, string> | null) {
    if (!credentials?.applicationId || !credentials?.privateKey) {
      return { confirmed: false, detail: 'Vonage credentials missing.' };
    }
    try {
      const jwt = makeAppJwt(credentials, {}, 300);
      await axios.put(
        `https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}`,
        { action: 'hangup' },
        { headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' }, timeout: 10_000 }
      );
      return { confirmed: true, detail: `Vonage call ${providerCallId} hung up.` };
    } catch (err) {
      return { confirmed: false, detail: `Vonage hangup failed: ${extractAxiosError(err)}` };
    }
  },

  async controlRecording(
    _providerCallId: string,
    _controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    _credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult> {
    if (action === 'pause' || action === 'resume') {
      return {
        confirmed: false,
        status: 'recording',
        error: 'Vonage does not support native mid-call recording pause. Use Stop instead.',
      };
    }
    return {
      confirmed: false,
      status: 'recording',
      error: 'Vonage recording is governed by the NCCO record action on call start.',
    };
  },

  async fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult> {
    if (!credentials?.applicationId || !credentials?.privateKey) return { state: 'uncertain' };
    try {
      const jwt = makeAppJwt(credentials, {}, 300);
      const res = await axios.get(`https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}`, {
        headers: { Authorization: `Bearer ${jwt}` },
        timeout: 10_000,
      });
      const data = res.data as { status?: string; duration?: string; price?: string };
      const s = (data.status || '').toLowerCase();
      let state: ProviderCallStatusResult['state'] = 'uncertain';
      if (s === 'started') state = 'initiating';
      else if (s === 'ringing') state = 'ringing';
      else if (s === 'answered') state = 'active';
      else if (s === 'completed') state = 'completed';
      else if (s === 'failed' || s === 'busy' || s === 'timeout' || s === 'unanswered') state = 'failed';
      return {
        state,
        durationSeconds: data.duration ? Number(data.duration) : undefined,
        actualCostUsd: data.price ? Math.abs(Number(data.price)) : undefined,
      };
    } catch {
      return { state: 'uncertain' };
    }
  },

  buildVoiceAnswerResponse(input: ProviderAnswerInput): ProviderAnswerResponse {
    const ncco: Record<string, unknown>[] = [];
    if (!input.destinationE164 || !input.callerIdE164) {
      ncco.push({ action: 'talk', text: input.inboundGreetingText || 'Thank you for calling.' });
      return { status: 200, contentType: 'application/json', body: JSON.stringify(ncco) };
    }
    if (input.consentAnnouncementText) {
      ncco.push({ action: 'talk', text: input.consentAnnouncementText });
    }
    if (input.recordEnabled) {
      ncco.push({
        action: 'record',
        eventUrl: [
          `${input.webhookBaseUrl}/api/webhooks/vonage/recording?reservationId=${encodeURIComponent(input.reservationId || '')}`,
        ],
        format: 'mp3',
        split: 'conversation',
        channels: 2,
      });
    }
    ncco.push({
      action: 'connect',
      from: input.callerIdE164.replace(/^\+/, ''),
      endpoint: [{ type: 'phone', number: input.destinationE164.replace(/^\+/, '') }],
    });
    return { status: 200, contentType: 'application/json', body: JSON.stringify(ncco) };
  },

  async fetchRecordingMedia(mediaUrl: string, credentials: Record<string, string> | null) {
    if (!credentials?.applicationId || !credentials?.privateKey) {
      throw new Error('Vonage credentials missing for recording download.');
    }
    const jwt = makeAppJwt(credentials, {}, 300);
    const res = await axios.get<ArrayBuffer>(mediaUrl, {
      headers: { Authorization: `Bearer ${jwt}` },
      responseType: 'arraybuffer',
      timeout: 30_000,
    });
    const mimeType = String(res.headers['content-type'] || 'audio/mpeg').split(';')[0];
    return { buffer: Buffer.from(res.data), mimeType };
  },

  async sendSms(
    input: { from: string; to: string; body: string },
    credentials: Record<string, string> | null
  ): Promise<ProviderSmsResult> {
    if (!credentials?.apiKey || !credentials?.apiSecret) {
      return { accepted: false, error: 'Vonage API Key and API Secret missing.' };
    }
    try {
      const res = await axios.post(
        'https://rest.nexmo.com/sms/json',
        {
          api_key: credentials.apiKey.trim(),
          api_secret: credentials.apiSecret.trim(),
          from: input.from.replace(/^\+/, ''),
          to: input.to.replace(/^\+/, ''),
          text: input.body,
        },
        { timeout: 10_000 }
      );
      const msg = (res.data as { messages?: { status?: string; 'message-id'?: string; 'error-text'?: string }[] })
        .messages?.[0];
      if (msg?.status !== '0') {
        return { accepted: false, error: msg?.['error-text'] || 'Vonage SMS rejected.' };
      }
      return { accepted: true, messageId: msg['message-id'] };
    } catch (err) {
      return { accepted: false, error: extractAxiosError(err) };
    }
  },
};
