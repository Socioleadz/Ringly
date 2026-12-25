import axios from 'axios';
import crypto from 'crypto';
import plivo from 'plivo';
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

export const PLIVO_CAPABILITY: CapabilityRegistryEntry = {
  providerId: 'plivo',
  displayName: 'Plivo',
  tier: 'extended',
  webrtcSdk: 'plivo-browser-sdk v2 (loginWithAccessToken JWT)',
  serverControlledOutbound:
    'Endpoint Answer URL XML ignores client headers and emits <Dial callerId="..."> using only the server reservation.',
  webhookSigningAlgorithm: 'HMAC-SHA256 base64 via plivo.validateV3Signature (replay-protected nonce)',
  webhookSignatureHeaders: ['x-plivo-signature-v3', 'x-plivo-signature-v3-nonce'],
  supportsInbound: true,
  supportsOutbound: true,
  supportsDtmfConsent: true,
  supportsRecordPause: false,
  supportsRecordStop: true,
  supportsProviderSpendCap: false,
  supportsGeoPermissions: true,
  recordingRetentionNote:
    'Supports start/stop recording REST API and dual-channel XML <Record>. Native mid-call pause is not supported.',
  callerIdRequirements: 'Verified caller ID or purchased Plivo number with STIR/SHAKEN enabled where required.',
  marketingRestrictions: 'Voice Geo Permissions bar disallowed countries with HTTP 403 / hangup cause 2030.',
  verifiedSourceUrl: 'https://www.plivo.com/docs/voice/api/overview/',
  verifiedDate: '2026-12-23',
  limitations: [
    'Mid-call recording pause is not supported across Plivo XML flows; use Stop instead.',
    'Always validate X-Plivo-Signature-V3 with X-Plivo-Signature-V3-Nonce.',
  ],
};

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildAuth(credentials: Record<string, string>) {
  return {
    username: credentials.authId.trim(),
    password: credentials.authToken.trim(),
  };
}

function extractAxiosError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const rawData = err.response?.data;
    if (rawData && typeof rawData === 'object') {
      const data = rawData as { error?: string; message?: string };
      if (data.error) return status ? `${status}: ${data.error}` : data.error;
      if (data.message) return status ? `${status}: ${data.message}` : data.message;
      const serialized = JSON.stringify(rawData).slice(0, 300);
      if (serialized && serialized !== '{}') return status ? `${status}: ${serialized}` : serialized;
    } else if (typeof rawData === 'string' && rawData.trim()) {
      const snippet = rawData.trim().slice(0, 300);
      return status ? `${status}: ${snippet}` : snippet;
    }
    return status ? `${err.message} (HTTP ${status})` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function parsePlivoWebhook(
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const providerEventId = String(
    payload.EventUUID ||
      headers['x-plivo-signature-v3-nonce'] ||
      `${payload.CallUUID || 'evt'}-${payload.CallStatus || payload.Event || 'event'}-${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12)}`
  );
  const eventType = String(payload.CallStatus || payload.Event || 'unknown');
  const rawStatus = eventType.toLowerCase();

  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus.includes('initiat') || rawStatus.includes('queued')) callStatus = 'initiating';
  else if (rawStatus.includes('ring')) callStatus = 'ringing';
  else if (rawStatus.includes('answer') || rawStatus.includes('in-progress')) callStatus = 'connected';
  else if (rawStatus.includes('completed') || rawStatus.includes('hangup')) callStatus = 'completed';
  else if (rawStatus.includes('busy') || rawStatus.includes('fail') || rawStatus.includes('cancel')) callStatus = 'failed';
  else if (rawStatus.includes('no-answer') || rawStatus.includes('timeout')) callStatus = 'missed';

  return {
    valid: true,
    providerEventId: `plivo:${providerEventId}`,
    eventType,
    reservationId: payload.reservationId ? String(payload.reservationId) : undefined,
    providerCallId: payload.CallUUID ? String(payload.CallUUID) : undefined,
    fromE164: payload.From ? String(payload.From) : undefined,
    toE164: payload.To ? String(payload.To) : undefined,
    callStatus,
    durationSeconds: payload.Duration !== undefined ? Math.max(0, Number(payload.Duration) || 0) : undefined,
    actualCostUsd: payload.TotalCost !== undefined ? Math.abs(Number(payload.TotalCost) || 0) : undefined,
    recordingId: payload.RecordingID ? String(payload.RecordingID) : undefined,
    recordingUrl: payload.RecordUrl ? String(payload.RecordUrl) : undefined,
    recordingMimeType: payload.RecordUrl ? 'audio/mpeg' : undefined,
    recordingDurationSeconds:
      payload.RecordingDuration !== undefined ? Math.max(0, Number(payload.RecordingDuration) || 0) : undefined,
    recordingStatus: payload.RecordUrl ? 'completed' : undefined,
  };
}

export const plivoProvider: TelephonyProviderAdapter = {
  id: 'plivo',
  capability: PLIVO_CAPABILITY,
  requiredCredentialFields: [
    { key: 'authId', label: 'Auth ID', secret: false, placeholder: 'MA...', required: true },
    { key: 'authToken', label: 'Auth Token', secret: true, placeholder: 'Plivo Auth Token', required: true },
    { key: 'appId', label: 'Voice Application ID', secret: false, placeholder: 'Application ID', required: true },
    { key: 'endpointUsername', label: 'WebRTC Endpoint Username (optional)', secret: false, placeholder: 'ringly_agent', required: false },
  ],

  verifyWebhookSignature({ url, rawBody, params, headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sig = headers['x-plivo-signature-v3'];
    const nonce = headers['x-plivo-signature-v3-nonce'];
    if (!sig || !nonce || !signingSecret) return false;
    try {
      const contentType = (headers['content-type'] || '').toLowerCase();
      const postParams = contentType.includes('application/x-www-form-urlencoded')
        ? params && Object.keys(params).length > 0
          ? params
          : Object.fromEntries(new URLSearchParams(rawBody).entries())
        : {};
      return Boolean(plivo.validateV3Signature('POST', url, nonce, signingSecret, sig, postParams));
    } catch {
      return false;
    }
  },

  parseWebhookPayload: parsePlivoWebhook,

  async verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult> {
    if (!credentials.authId || !credentials.authToken) {
      return { verified: false, error: 'Plivo requires Auth ID and Auth Token.' };
    }
    try {
      const res = await axios.get(`https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/`, {
        auth: buildAuth(credentials),
        timeout: 10_000,
      });
      const data = res.data as { name?: string; cash_credits?: string };
      return {
        verified: true,
        accountLabel: data.name || credentials.authId,
        capabilitiesDetected: {
          voice: Boolean(credentials.appId),
          sms: true,
          video: false,
          recordingPause: false,
          cashCredits: data.cash_credits || '0',
        },
      };
    } catch (err) {
      return { verified: false, error: `Plivo verification failed: ${extractAxiosError(err)}` };
    }
  },

  async createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult> {
    if (!credentials?.authId || !credentials?.authToken || !credentials?.appId) {
      throw new Error('Plivo WebRTC requires Auth ID, Auth Token, and Voice Application ID.');
    }
    const sub = (credentials.endpointUsername || `ringly_${workspaceId}_${userId}`).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64);
    try {
      const res = await axios.post(
        `https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/JWT/Token/`,
        {
          iss: credentials.authId.trim(),
          sub,
          app: credentials.appId.trim(),
          per: {
            voice: {
              incoming_allow: true,
              outgoing_allow: true,
            },
          },
          exp: Math.floor(Date.now() / 1000) + 300,
        },
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const token = (res.data as { token?: string }).token;
      if (!token) throw new Error('Plivo did not return a JWT token.');
      return {
        token,
        expiresInSeconds: 300,
        pstnDirectDialAllowed: false,
        providerId: 'plivo',
        identity: sub,
        note: 'Live Plivo Browser SDK v2 JWT issued.',
      };
    } catch (err) {
      throw new Error(`Failed to mint Plivo WebRTC token: ${extractAxiosError(err)}`);
    }
  },

  async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
    if (!req.credentials?.authId || !req.credentials?.authToken) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PROVIDER_CREDENTIALS_MISSING',
        errorMessage: 'Plivo credentials missing. Configure them in Admin → Providers.',
      };
    }
    if (!req.webhookBaseUrl || !/^https:\/\//i.test(req.webhookBaseUrl)) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PUBLIC_HTTPS_WEBHOOK_REQUIRED',
        errorMessage: 'Live Plivo calling requires a public HTTPS APP_URL for XML Answer and Event webhooks.',
      };
    }

    try {
      const res = await axios.post(
        `https://api.plivo.com/v1/Account/${encodeURIComponent(req.credentials.authId)}/Call/`,
        {
          from: req.callerIdE164,
          to: req.destinationE164,
          answer_url: `${req.webhookBaseUrl}/api/webhooks/plivo/answer?reservationId=${encodeURIComponent(req.reservationId)}`,
          answer_method: 'POST',
          hangup_url: `${req.webhookBaseUrl}/api/webhooks/plivo?reservationId=${encodeURIComponent(req.reservationId)}`,
          hangup_method: 'POST',
          time_limit: req.maxDurationSeconds,
        },
        { auth: buildAuth(req.credentials), timeout: 15_000 }
      );
      const data = res.data as { request_uuid?: string };
      return {
        accepted: true,
        providerCallId: data.request_uuid,
        status: 'initiating',
      };
    } catch (err) {
      const isTimeout = axios.isAxiosError(err) && (err.code === 'ECONNABORTED' || !err.response);
      return {
        accepted: false,
        status: isTimeout ? 'uncertain' : 'failed',
        errorCode: isTimeout ? 'PROVIDER_TIMEOUT' : 'PLIVO_API_ERROR',
        errorMessage: `Plivo call initiation failed: ${extractAxiosError(err)}`,
      };
    }
  },

  async terminateCall(providerCallId: string, credentials: Record<string, string> | null) {
    if (!credentials?.authId || !credentials?.authToken) {
      return { confirmed: false, detail: 'Plivo credentials missing.' };
    }
    try {
      await axios.delete(
        `https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/Call/${encodeURIComponent(providerCallId)}/`,
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      return { confirmed: true, detail: `Plivo call ${providerCallId} terminated.` };
    } catch (err) {
      return { confirmed: false, detail: `Plivo terminate failed: ${extractAxiosError(err)}` };
    }
  },

  async controlRecording(
    providerCallId: string,
    _controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult> {
    if (action === 'pause' || action === 'resume') {
      return {
        confirmed: false,
        status: 'recording',
        error: 'Plivo does not support native mid-call recording pause. Use Stop instead.',
      };
    }
    if (!credentials?.authId || !credentials?.authToken) {
      return { confirmed: false, status: 'recording', error: 'Plivo credentials missing.' };
    }
    const url = `https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/Call/${encodeURIComponent(providerCallId)}/Record/`;
    try {
      if (action === 'start') {
        await axios.post(url, { file_format: 'mp3' }, { auth: buildAuth(credentials), timeout: 10_000 });
        return { confirmed: true, status: 'recording' };
      }
      await axios.delete(url, { auth: buildAuth(credentials), timeout: 10_000 });
      return { confirmed: true, status: 'stopped' };
    } catch (err) {
      return { confirmed: false, status: 'recording', error: `Plivo recording ${action} failed: ${extractAxiosError(err)}` };
    }
  },

  async fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult> {
    if (!credentials?.authId || !credentials?.authToken) return { state: 'uncertain' };
    try {
      const res = await axios.get(
        `https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/Call/${encodeURIComponent(providerCallId)}/`,
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const data = res.data as { call_duration?: number; total_amount?: string; call_state?: string };
      return {
        state: data.call_state === 'ANSWER' ? 'active' : 'completed',
        durationSeconds: data.call_duration,
        actualCostUsd: data.total_amount ? Math.abs(Number(data.total_amount)) : undefined,
      };
    } catch {
      return { state: 'uncertain' };
    }
  },

  buildVoiceAnswerResponse(input: ProviderAnswerInput): ProviderAnswerResponse {
    if (!input.destinationE164 || !input.callerIdE164) {
      const msg = escapeXml(input.inboundGreetingText || 'Thank you for calling.');
      return {
        status: 200,
        contentType: 'application/xml',
        body: `<?xml version="1.0" encoding="UTF-8"?><Response><Speak>${msg}</Speak></Response>`,
      };
    }
    const say = input.consentAnnouncementText ? `<Speak>${escapeXml(input.consentAnnouncementText)}</Speak>` : '';
    const recordXml = input.recordEnabled
      ? `<Record startOnDialAnswer="true" redirect="false" callbackUrl="${escapeXml(`${input.webhookBaseUrl}/api/webhooks/plivo/recording?reservationId=${encodeURIComponent(input.reservationId || '')}`)}" />`
      : '';
    const timeLimit = input.maxDurationSeconds ? ` timeLimit="${input.maxDurationSeconds}"` : '';
    return {
      status: 200,
      contentType: 'application/xml',
      body: `<?xml version="1.0" encoding="UTF-8"?><Response>${say}${recordXml}<Dial callerId="${escapeXml(input.callerIdE164)}"${timeLimit}><Number>${escapeXml(input.destinationE164)}</Number></Dial></Response>`,
    };
  },

  async fetchRecordingMedia(mediaUrl: string, credentials: Record<string, string> | null) {
    const res = await axios.get<ArrayBuffer>(mediaUrl, {
      auth: credentials?.authId && credentials?.authToken ? buildAuth(credentials) : undefined,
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
    if (!credentials?.authId || !credentials?.authToken) {
      return { accepted: false, error: 'Plivo credentials missing.' };
    }
    try {
      const res = await axios.post(
        `https://api.plivo.com/v1/Account/${encodeURIComponent(credentials.authId)}/Message/`,
        { src: input.from, dst: input.to, text: input.body },
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const data = res.data as { message_uuid?: string[] };
      return { accepted: true, messageId: data.message_uuid?.[0] };
    } catch (err) {
      return { accepted: false, error: extractAxiosError(err) };
    }
  },
};
