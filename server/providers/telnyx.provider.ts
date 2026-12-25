import axios from 'axios';
import crypto from 'crypto';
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

export const TELNYX_CAPABILITY: CapabilityRegistryEntry = {
  providerId: 'telnyx',
  displayName: 'Telnyx',
  tier: 'core',
  webrtcSdk: '@telnyx/webrtc (TelnyxRTC login_token)',
  serverControlledOutbound:
    'Credential Connection with outbound.call_parking_enabled = true parks WebRTC dials so Call Control v2 backend authorizes and bridges.',
  webhookSigningAlgorithm: 'Ed25519 asymmetric signature over "{timestamp}|{rawBody}"',
  webhookSignatureHeaders: ['telnyx-signature-ed25519', 'telnyx-timestamp'],
  supportsInbound: true,
  supportsOutbound: true,
  supportsDtmfConsent: true,
  supportsRecordPause: true,
  supportsRecordStop: true,
  supportsProviderSpendCap: true,
  supportsGeoPermissions: true,
  recordingRetentionNote:
    'Call Control v2 record_start/record_pause/record_resume/record_stop; download URLs arrive on call.recording.saved.',
  callerIdRequirements: 'Purchased/verified Telnyx DID linked to an Outbound Voice Profile.',
  marketingRestrictions: 'Outbound Voice Profile governs country prefixes, max destination rate, and daily spend caps.',
  verifiedSourceUrl: 'https://developers.telnyx.com/docs/voice/programmable-voice',
  verifiedDate: '2026-12-23',
  limitations: [
    'Call parking must be explicitly enabled on the Credential Connection to prevent unapproved WebRTC PSTN dialing.',
    'record_pause confirms via HTTP response rather than emitting a separate webhook event.',
  ],
};

function authHeaders(credentials: Record<string, string>) {
  return {
    Authorization: `Bearer ${credentials.apiKey.trim()}`,
    'Content-Type': 'application/json',
  };
}

function extractAxiosError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const rawData = err.response?.data;
    if (rawData && typeof rawData === 'object') {
      const data = rawData as {
        errors?: { detail?: string; title?: string }[];
        message?: string;
        error?: string;
      };
      const firstErr = data.errors?.[0]?.detail || data.errors?.[0]?.title;
      if (firstErr) return status ? `${status}: ${firstErr}` : firstErr;
      if (data.message) return status ? `${status}: ${data.message}` : data.message;
      if (data.error) return status ? `${status}: ${data.error}` : data.error;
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

export function parseTelnyxWebhook(
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const dataObj = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
  const nested = (dataObj.payload && typeof dataObj.payload === 'object' ? dataObj.payload : {}) as Record<string, unknown>;

  const providerEventId = String(
    dataObj.id ||
      headers['x-webhook-id'] ||
      crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)
  );
  const eventType = String(dataObj.event_type || 'unknown');
  const rawStatus = eventType.toLowerCase();

  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus.includes('call.initiated')) callStatus = 'initiating';
  else if (rawStatus.includes('ringing')) callStatus = 'ringing';
  else if (rawStatus.includes('call.answered')) callStatus = 'connected';
  else if (rawStatus.includes('call.hangup')) callStatus = 'completed';
  else if (rawStatus.includes('fail')) callStatus = 'failed';

  let reservationId: string | undefined;
  if (typeof nested.client_state === 'string' && nested.client_state) {
    try {
      const decoded = Buffer.from(nested.client_state, 'base64').toString('utf8');
      reservationId = decoded.startsWith('res_') ? decoded : nested.client_state;
    } catch {
      reservationId = nested.client_state;
    }
  }

  const urls = (nested.recording_urls && typeof nested.recording_urls === 'object'
    ? nested.recording_urls
    : {}) as Record<string, unknown>;
  const recordingUrl = typeof urls.wav === 'string' ? urls.wav : typeof urls.mp3 === 'string' ? urls.mp3 : undefined;

  return {
    valid: true,
    providerEventId: `telnyx:${providerEventId}`,
    eventType,
    reservationId,
    providerCallId: nested.call_control_id ? String(nested.call_control_id) : undefined,
    fromE164: nested.from ? String(nested.from) : undefined,
    toE164: nested.to ? String(nested.to) : undefined,
    callStatus,
    durationSeconds: nested.duration_secs !== undefined ? Math.max(0, Number(nested.duration_secs) || 0) : undefined,
    recordingId: nested.recording_id ? String(nested.recording_id) : undefined,
    recordingUrl,
    recordingMimeType: urls.wav ? 'audio/wav' : urls.mp3 ? 'audio/mpeg' : undefined,
    recordingStatus: rawStatus === 'call.recording.saved' ? 'completed' : undefined,
  };
}

export const telnyxProvider: TelephonyProviderAdapter = {
  id: 'telnyx',
  capability: TELNYX_CAPABILITY,
  requiredCredentialFields: [
    { key: 'apiKey', label: 'API Key (v2)', secret: true, placeholder: 'KEY...', required: true },
    { key: 'publicKey', label: 'Ed25519 Webhook Public Key', secret: false, placeholder: 'Base64 Ed25519 Public Key', required: true },
    { key: 'credentialConnectionId', label: 'Credential / Call Control Connection ID', secret: false, placeholder: 'Connection ID', required: true },
    { key: 'outboundVoiceProfileId', label: 'Outbound Voice Profile ID', secret: false, placeholder: 'Profile ID', required: false },
    { key: 'messagingProfileId', label: 'Messaging Profile ID (optional SMS)', secret: false, placeholder: 'Profile ID', required: false },
  ],

  verifyWebhookSignature({ rawBody, headers, publicKeyBase64, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sigB64 = headers['telnyx-signature-ed25519'];
    const timestamp = headers['telnyx-timestamp'];
    const pubKey = publicKeyBase64 || signingSecret;
    if (!sigB64 || !timestamp || !pubKey) return false;
    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
      return false;
    }
    try {
      const signedPayload = Buffer.from(`${timestamp}|${rawBody}`, 'utf8');
      const signature = Buffer.from(sigB64, 'base64');
      const keyObj = crypto.createPublicKey({
        key: Buffer.concat([
          Buffer.from('302a300506032b6570032100', 'hex'),
          Buffer.from(pubKey.trim(), 'base64'),
        ]),
        format: 'der',
        type: 'spki',
      });
      return crypto.verify(null, signedPayload, keyObj, signature);
    } catch {
      return false;
    }
  },

  parseWebhookPayload: parseTelnyxWebhook,

  async verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult> {
    if (!credentials.apiKey) {
      return { verified: false, error: 'Telnyx requires an API Key (v2).' };
    }
    try {
      const res = await axios.get('https://api.telnyx.com/v2/balance', {
        headers: authHeaders(credentials),
        timeout: 10_000,
      });
      const balance = (res.data as { data?: { balance?: string; currency?: string } }).data;
      return {
        verified: true,
        accountLabel: balance?.balance ? `Balance ${balance.balance} ${balance.currency || 'USD'}` : 'Verified Telnyx v2',
        capabilitiesDetected: {
          voice: Boolean(credentials.credentialConnectionId),
          sms: Boolean(credentials.messagingProfileId),
          video: false,
          recordingPause: true,
        },
      };
    } catch (err) {
      return { verified: false, error: `Telnyx verification failed: ${extractAxiosError(err)}` };
    }
  },

  async createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult> {
    if (!credentials?.apiKey || !credentials?.credentialConnectionId) {
      throw new Error('Telnyx WebRTC requires API Key and Credential Connection ID.');
    }
    try {
      const res = await axios.post(
        `https://api.telnyx.com/v2/telephony_credentials/${encodeURIComponent(credentials.credentialConnectionId)}/token`,
        {},
        { headers: authHeaders(credentials), timeout: 10_000 }
      );
      const token = typeof res.data === 'string' ? res.data : (res.data as { data?: string }).data;
      if (!token) throw new Error('Telnyx did not return a login token.');
      return {
        token,
        expiresInSeconds: 300,
        pstnDirectDialAllowed: false,
        providerId: 'telnyx',
        identity: `ringly_${workspaceId}_${userId}`,
        note: 'Live Telnyx WebRTC login_token issued.',
      };
    } catch (err) {
      throw new Error(`Failed to mint Telnyx WebRTC token: ${extractAxiosError(err)}`);
    }
  },

  async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
    if (!req.credentials?.apiKey || !req.credentials?.credentialConnectionId) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PROVIDER_CREDENTIALS_MISSING',
        errorMessage: 'Telnyx credentials missing. Configure API Key and Credential Connection ID in Admin → Providers.',
      };
    }
    if (!req.webhookBaseUrl || !/^https:\/\//i.test(req.webhookBaseUrl)) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PUBLIC_HTTPS_WEBHOOK_REQUIRED',
        errorMessage: 'Live Telnyx Call Control v2 requires a public HTTPS APP_URL for webhooks.',
      };
    }

    try {
      const body: Record<string, unknown> = {
        connection_id: req.credentials.credentialConnectionId.trim(),
        to: req.destinationE164,
        from: req.callerIdE164,
        timeout_secs: Math.min(120, Math.max(15, req.maxDurationSeconds)),
        client_state: Buffer.from(req.reservationId, 'utf8').toString('base64'),
        webhook_url: `${req.webhookBaseUrl}/api/webhooks/telnyx`,
      };
      if (req.recordEnabled) {
        body.record = 'record-from-answer';
        body.record_channels = 'dual';
        body.record_format = 'wav';
      }
      const res = await axios.post('https://api.telnyx.com/v2/calls', body, {
        headers: authHeaders(req.credentials),
        timeout: 15_000,
      });
      const data = (res.data as { data?: { call_control_id?: string } }).data;
      return {
        accepted: true,
        providerCallId: data?.call_control_id,
        status: 'initiating',
      };
    } catch (err) {
      const isTimeout = axios.isAxiosError(err) && (err.code === 'ECONNABORTED' || !err.response);
      return {
        accepted: false,
        status: isTimeout ? 'uncertain' : 'failed',
        errorCode: isTimeout ? 'PROVIDER_TIMEOUT' : 'TELNYX_API_ERROR',
        errorMessage: `Telnyx call initiation failed: ${extractAxiosError(err)}`,
      };
    }
  },

  async terminateCall(providerCallId: string, credentials: Record<string, string> | null) {
    if (!credentials?.apiKey) return { confirmed: false, detail: 'Telnyx credentials missing.' };
    try {
      await axios.post(
        `https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/hangup`,
        {},
        { headers: authHeaders(credentials), timeout: 10_000 }
      );
      return { confirmed: true, detail: `Telnyx call ${providerCallId} hung up.` };
    } catch (err) {
      return { confirmed: false, detail: `Telnyx hangup failed: ${extractAxiosError(err)}` };
    }
  },

  async controlRecording(
    providerCallId: string,
    _controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult> {
    if (!credentials?.apiKey) {
      return { confirmed: false, status: 'recording', error: 'Telnyx credentials missing.' };
    }
    const actionMap = {
      start: 'record_start',
      pause: 'record_pause',
      resume: 'record_resume',
      stop: 'record_stop',
    } as const;
    const payload = action === 'start' ? { format: 'wav', channels: 'dual' } : {};
    try {
      await axios.post(
        `https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/${actionMap[action]}`,
        payload,
        { headers: authHeaders(credentials), timeout: 10_000 }
      );
      return { confirmed: true, status: action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'recording' };
    } catch (err) {
      return { confirmed: false, status: 'recording', error: `Telnyx recording ${action} failed: ${extractAxiosError(err)}` };
    }
  },

  async fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult> {
    if (!credentials?.apiKey) return { state: 'uncertain' };
    try {
      const res = await axios.get(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}`, {
        headers: authHeaders(credentials),
        timeout: 10_000,
      });
      const data = (res.data as { data?: { is_alive?: boolean } }).data;
      return { state: data?.is_alive ? 'active' : 'completed' };
    } catch {
      return { state: 'uncertain' };
    }
  },

  buildVoiceAnswerResponse(input: ProviderAnswerInput): ProviderAnswerResponse {
    return {
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        provider: 'telnyx',
        reservationId: input.reservationId ?? null,
        mode: 'call_control_v2',
      }),
    };
  },

  async fetchRecordingMedia(mediaUrl: string, credentials: Record<string, string> | null) {
    const res = await axios.get<ArrayBuffer>(mediaUrl, {
      headers: credentials?.apiKey ? { Authorization: `Bearer ${credentials.apiKey.trim()}` } : undefined,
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
    if (!credentials?.apiKey) return { accepted: false, error: 'Telnyx credentials missing.' };
    try {
      const res = await axios.post(
        'https://api.telnyx.com/v2/messages',
        {
          from: input.from,
          to: input.to,
          text: input.body,
          messaging_profile_id: credentials.messagingProfileId || undefined,
        },
        { headers: authHeaders(credentials), timeout: 10_000 }
      );
      const data = (res.data as { data?: { id?: string } }).data;
      return { accepted: true, messageId: data?.id };
    } catch (err) {
      return { accepted: false, error: extractAxiosError(err) };
    }
  },
};
