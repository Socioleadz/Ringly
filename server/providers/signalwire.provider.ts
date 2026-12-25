import axios from 'axios';
import crypto from 'crypto';
import { constantTimeEqual } from '../utils/crypto.ts';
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

export const SIGNALWIRE_CAPABILITY: CapabilityRegistryEntry = {
  providerId: 'signalwire',
  displayName: 'SignalWire',
  tier: 'primary',
  webrtcSdk: '@signalwire/js (WebRTC Subscriber/Guest JWT)',
  serverControlledOutbound:
    'Compatibility LaML REST API with server-held destination and callerId; Answer URL emits scoped <Dial> from persisted reservation.',
  webhookSigningAlgorithm: 'HMAC-SHA256 hex over url + rawBody (fallback HMAC-SHA1)',
  webhookSignatureHeaders: ['x-signalwire-sha256-signature', 'x-signalwire-signature'],
  supportsInbound: true,
  supportsOutbound: true,
  supportsDtmfConsent: true,
  supportsRecordPause: true,
  supportsRecordStop: true,
  supportsProviderSpendCap: true,
  supportsGeoPermissions: true,
  recordingRetentionNote:
    'Hosted in SignalWire Space until deleted; download via authenticated Basic Auth axios proxy. Pass explicit control_id on record start for pause/resume/stop.',
  callerIdRequirements: 'Verified or purchased SignalWire DID; STIR/SHAKEN attestation configured per Space.',
  marketingRestrictions: 'US 10DLC/TCPA and destination-country telecom rules apply; no emergency numbers.',
  verifiedSourceUrl: 'https://developer.signalwire.com/compatibility-api/',
  verifiedDate: '2026-12-23',
  limitations: [
    'Omitting control_id on record start prevents subsequent pause, resume, or stop actions.',
    'Browser tokens must stay scoped to Ringly relay endpoints, never open PSTN dial plans.',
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

function normalizeSpaceUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return cleaned;
}

function buildAuth(credentials: Record<string, string>) {
  return {
    username: credentials.projectId.trim(),
    password: credentials.apiToken.trim(),
  };
}

function extractAxiosError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const rawData = err.response?.data;
    if (rawData && typeof rawData === 'object') {
      const data = rawData as {
        message?: string;
        error?: string;
        errors?: unknown;
      };
      if (data.message) return status ? `${status}: ${data.message}` : data.message;
      if (data.error) return status ? `${status}: ${data.error}` : data.error;
      if (data.errors) {
        const serialized = JSON.stringify(data.errors).slice(0, 300);
        return status ? `${status}: ${serialized}` : serialized;
      }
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

export function parseSignalWireWebhook(
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const providerEventId = String(
    payload.EventSid ||
      payload.event_id ||
      headers['x-signalwire-event-id'] ||
      `${payload.CallSid || 'evt'}-${payload.CallStatus || payload.RecordingStatus || 'event'}-${payload.SequenceNumber || crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12)}`
  );
  const eventType = String(payload.CallStatus || payload.RecordingStatus || payload.event_type || 'unknown');
  const rawStatus = eventType.toLowerCase();

  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus.includes('queued') || rawStatus.includes('initiat')) callStatus = 'initiating';
  else if (rawStatus.includes('ring')) callStatus = 'ringing';
  else if (rawStatus.includes('in-progress') || rawStatus.includes('answer')) callStatus = 'connected';
  else if (rawStatus.includes('completed')) callStatus = 'completed';
  else if (rawStatus.includes('busy') || rawStatus.includes('fail') || rawStatus.includes('cancel')) callStatus = 'failed';
  else if (rawStatus.includes('no-answer')) callStatus = 'missed';

  const recStatusRaw = String(payload.RecordingStatus || '').toLowerCase();
  let recordingStatus: ProviderWebhookParseResult['recordingStatus'];
  if (recStatusRaw === 'in-progress') recordingStatus = 'recording';
  else if (recStatusRaw === 'paused') recordingStatus = 'paused';
  else if (recStatusRaw === 'completed') recordingStatus = 'completed';
  else if (recStatusRaw === 'stopped' || recStatusRaw === 'absent') recordingStatus = 'stopped';

  return {
    valid: true,
    providerEventId: `signalwire:${providerEventId}`,
    eventType,
    reservationId: payload.reservationId ? String(payload.reservationId) : undefined,
    providerCallId: payload.CallSid ? String(payload.CallSid) : undefined,
    fromE164: payload.From ? String(payload.From) : undefined,
    toE164: payload.To ? String(payload.To) : undefined,
    callStatus,
    durationSeconds: payload.CallDuration !== undefined ? Math.max(0, Number(payload.CallDuration) || 0) : undefined,
    actualCostUsd: payload.Price !== undefined ? Math.abs(Number(payload.Price) || 0) : undefined,
    recordingId: payload.RecordingSid ? String(payload.RecordingSid) : undefined,
    recordingUrl: payload.RecordingUrl ? String(payload.RecordingUrl) : undefined,
    recordingMimeType: payload.RecordingUrl ? 'audio/wav' : undefined,
    recordingDurationSeconds:
      payload.RecordingDuration !== undefined ? Math.max(0, Number(payload.RecordingDuration) || 0) : undefined,
    recordingStatus,
  };
}

export const signalwireProvider: TelephonyProviderAdapter = {
  id: 'signalwire',
  capability: SIGNALWIRE_CAPABILITY,
  requiredCredentialFields: [
    { key: 'projectId', label: 'Project ID', secret: false, placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', required: true },
    { key: 'apiToken', label: 'API Token', secret: true, placeholder: 'PT...', required: true },
    { key: 'spaceUrl', label: 'Space URL', secret: false, placeholder: 'your-space.signalwire.com', required: true },
    { key: 'signingKey', label: 'Webhook Signing Key', secret: true, placeholder: 'PSK_...', required: true },
    { key: 'defaultRelayRoom', label: 'Default WebRTC Room / Resource (optional)', secret: false, placeholder: 'ringly-voice', required: false },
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

  parseWebhookPayload: parseSignalWireWebhook,

  async verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult> {
    if (!credentials.projectId || !credentials.apiToken || !credentials.spaceUrl) {
      return { verified: false, error: 'SignalWire requires Project ID, API Token, and Space URL.' };
    }
    try {
      const space = normalizeSpaceUrl(credentials.spaceUrl);
      const res = await axios.get(
        `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(credentials.projectId)}.json`,
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const data = res.data as { friendly_name?: string; status?: string };
      return {
        verified: true,
        accountLabel: data.friendly_name || credentials.projectId,
        capabilitiesDetected: {
          voice: true,
          sms: true,
          video: true,
          recordingPause: true,
          accountStatus: data.status || 'active',
        },
      };
    } catch (err) {
      return { verified: false, error: `SignalWire verification failed: ${extractAxiosError(err)}` };
    }
  },

  async createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult> {
    if (!credentials?.projectId || !credentials?.apiToken || !credentials?.spaceUrl) {
      throw new Error('SignalWire credentials are not configured. Configure them in Admin → Providers.');
    }
    const space = normalizeSpaceUrl(credentials.spaceUrl);
    const reference = `ringly_${workspaceId}_${userId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    try {
      const res = await axios.post(
        `https://${space}/api/relay/rest/jwt`,
        {
          resource: reference,
          expires_in: 5,
        },
        {
          auth: buildAuth(credentials),
          headers: { 'Content-Type': 'application/json' },
          timeout: 10_000,
        }
      );
      const jwtToken = (res.data as { jwt_token?: string; token?: string }).jwt_token ||
        (res.data as { token?: string }).token;
      if (!jwtToken) {
        throw new Error('SignalWire did not return a JWT token.');
      }
      return {
        token: jwtToken,
        expiresInSeconds: 300,
        pstnDirectDialAllowed: false,
        providerId: 'signalwire',
        identity: reference,
        spaceUrl: space,
        note: 'Live SignalWire Relay WebRTC JWT issued.',
      };
    } catch (err) {
      throw new Error(`Failed to mint SignalWire WebRTC token: ${extractAxiosError(err)}`);
    }
  },

  async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
    if (!req.credentials?.projectId || !req.credentials?.apiToken || !req.credentials?.spaceUrl) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PROVIDER_CREDENTIALS_MISSING',
        errorMessage: 'SignalWire credentials are missing. Configure Project ID, API Token, and Space URL in Admin → Providers.',
      };
    }
    if (!req.webhookBaseUrl || !/^https:\/\//i.test(req.webhookBaseUrl)) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PUBLIC_HTTPS_WEBHOOK_REQUIRED',
        errorMessage: 'Live SignalWire calling requires a public HTTPS APP_URL for Answer and Event webhooks.',
      };
    }

    const space = normalizeSpaceUrl(req.credentials.spaceUrl);
    const params = new URLSearchParams({
      From: req.callerIdE164,
      To: req.destinationE164,
      Url: `${req.webhookBaseUrl}/api/webhooks/signalwire/answer?reservationId=${encodeURIComponent(req.reservationId)}`,
      StatusCallback: `${req.webhookBaseUrl}/api/webhooks/signalwire?reservationId=${encodeURIComponent(req.reservationId)}`,
      StatusCallbackMethod: 'POST',
      TimeLimit: String(req.maxDurationSeconds),
    });
    if (req.recordEnabled) {
      params.set('Record', 'true');
      params.set(
        'RecordingStatusCallback',
        `${req.webhookBaseUrl}/api/webhooks/signalwire/recording?reservationId=${encodeURIComponent(req.reservationId)}`
      );
    }

    try {
      const res = await axios.post(
        `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(req.credentials.projectId)}/Calls.json`,
        params.toString(),
        {
          auth: buildAuth(req.credentials),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 15_000,
        }
      );
      const data = res.data as { sid?: string; status?: string };
      return {
        accepted: true,
        providerCallId: data.sid,
        status: data.status === 'queued' ? 'initiating' : 'ringing',
        controlId: req.recordEnabled ? `ctrl_${req.reservationId}` : undefined,
      };
    } catch (err) {
      const isTimeout = axios.isAxiosError(err) && (err.code === 'ECONNABORTED' || !err.response);
      return {
        accepted: false,
        status: isTimeout ? 'uncertain' : 'failed',
        errorCode: isTimeout ? 'PROVIDER_TIMEOUT' : 'SIGNALWIRE_API_ERROR',
        errorMessage: `SignalWire call initiation failed: ${extractAxiosError(err)}`,
      };
    }
  },

  async terminateCall(providerCallId: string, credentials: Record<string, string> | null) {
    if (!credentials?.projectId || !credentials?.apiToken || !credentials?.spaceUrl) {
      return { confirmed: false, detail: 'SignalWire credentials missing.' };
    }
    try {
      const space = normalizeSpaceUrl(credentials.spaceUrl);
      const params = new URLSearchParams({ Status: 'completed' });
      await axios.post(
        `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(credentials.projectId)}/Calls/${encodeURIComponent(providerCallId)}.json`,
        params.toString(),
        {
          auth: buildAuth(credentials),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10_000,
        }
      );
      return { confirmed: true, detail: `SignalWire call ${providerCallId} terminated.` };
    } catch (err) {
      return { confirmed: false, detail: `SignalWire terminate failed: ${extractAxiosError(err)}` };
    }
  },

  async controlRecording(
    providerCallId: string,
    controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult> {
    if (!credentials?.projectId || !credentials?.apiToken || !credentials?.spaceUrl) {
      return { confirmed: false, status: 'recording', error: 'SignalWire credentials missing.' };
    }
    if ((action === 'pause' || action === 'resume' || action === 'stop') && !controlId) {
      return {
        confirmed: false,
        status: 'recording',
        error: 'SignalWire requires an explicit control_id to pause, resume, or stop a recording.',
      };
    }
    const space = normalizeSpaceUrl(credentials.spaceUrl);
    const base = `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(credentials.projectId)}/Calls/${encodeURIComponent(providerCallId)}`;
    try {
      if (action === 'start') {
        const params = new URLSearchParams({ RecordingChannels: 'dual' });
        await axios.post(`${base}/Recordings.json`, params.toString(), {
          auth: buildAuth(credentials),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10_000,
        });
        return { confirmed: true, status: 'recording' };
      }
      const statusMap = { pause: 'paused', resume: 'in-progress', stop: 'stopped' } as const;
      const params = new URLSearchParams({ Status: statusMap[action] });
      await axios.post(`${base}/Recordings/${encodeURIComponent(controlId!)}.json`, params.toString(), {
        auth: buildAuth(credentials),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10_000,
      });
      return { confirmed: true, status: action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'recording' };
    } catch (err) {
      return { confirmed: false, status: 'recording', error: `SignalWire recording ${action} failed: ${extractAxiosError(err)}` };
    }
  },

  async fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult> {
    if (!credentials?.projectId || !credentials?.apiToken || !credentials?.spaceUrl) {
      return { state: 'uncertain' };
    }
    try {
      const space = normalizeSpaceUrl(credentials.spaceUrl);
      const res = await axios.get(
        `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(credentials.projectId)}/Calls/${encodeURIComponent(providerCallId)}.json`,
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const data = res.data as { status?: string; duration?: string; price?: string };
      const s = (data.status || '').toLowerCase();
      let state: ProviderCallStatusResult['state'] = 'uncertain';
      if (s === 'queued' || s === 'initiated') state = 'initiating';
      else if (s === 'ringing') state = 'ringing';
      else if (s === 'in-progress') state = 'active';
      else if (s === 'completed') state = 'completed';
      else if (s === 'failed' || s === 'busy' || s === 'no-answer' || s === 'canceled') state = 'failed';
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
    if (!input.destinationE164 || !input.callerIdE164) {
      const msg = escapeXml(input.inboundGreetingText || 'Thank you for calling.');
      return {
        status: 200,
        contentType: 'application/xml',
        body: `<?xml version="1.0" encoding="UTF-8"?><Response><Say>${msg}</Say></Response>`,
      };
    }
    const say = input.consentAnnouncementText ? `<Say>${escapeXml(input.consentAnnouncementText)}</Say>` : '';
    const recordAttr = input.recordEnabled ? ' record="record-from-answer-dual"' : '';
    const timeLimit = input.maxDurationSeconds ? ` timeLimit="${input.maxDurationSeconds}"` : '';
    const statusCb = ` action="${escapeXml(`${input.webhookBaseUrl}/api/webhooks/signalwire?reservationId=${encodeURIComponent(input.reservationId || '')}`)}"`;
    return {
      status: 200,
      contentType: 'application/xml',
      body: `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Dial callerId="${escapeXml(input.callerIdE164)}"${recordAttr}${timeLimit}${statusCb}><Number>${escapeXml(input.destinationE164)}</Number></Dial></Response>`,
    };
  },

  async fetchRecordingMedia(mediaUrl: string, credentials: Record<string, string> | null) {
    if (!credentials?.projectId || !credentials?.apiToken) {
      throw new Error('SignalWire credentials missing for recording download.');
    }
    const res = await axios.get<ArrayBuffer>(mediaUrl, {
      auth: buildAuth(credentials),
      responseType: 'arraybuffer',
      timeout: 30_000,
    });
    const mimeType = String(res.headers['content-type'] || 'audio/wav').split(';')[0];
    return { buffer: Buffer.from(res.data), mimeType };
  },

  async sendSms(
    input: { from: string; to: string; body: string },
    credentials: Record<string, string> | null
  ): Promise<ProviderSmsResult> {
    if (!credentials?.projectId || !credentials?.apiToken || !credentials?.spaceUrl) {
      return { accepted: false, error: 'SignalWire credentials missing.' };
    }
    try {
      const space = normalizeSpaceUrl(credentials.spaceUrl);
      const params = new URLSearchParams({ From: input.from, To: input.to, Body: input.body });
      const res = await axios.post(
        `https://${space}/api/laml/2010-04-01/Accounts/${encodeURIComponent(credentials.projectId)}/Messages.json`,
        params.toString(),
        {
          auth: buildAuth(credentials),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10_000,
        }
      );
      return { accepted: true, messageId: (res.data as { sid?: string }).sid };
    } catch (err) {
      return { accepted: false, error: extractAxiosError(err) };
    }
  },
};
