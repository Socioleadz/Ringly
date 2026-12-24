import axios from 'axios';
import crypto from 'crypto';
import twilio from 'twilio';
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

export const TWILIO_CAPABILITY: CapabilityRegistryEntry = {
  providerId: 'twilio',
  displayName: 'Twilio',
  tier: 'core',
  webrtcSdk: '@twilio/voice-sdk v2.x',
  serverControlledOutbound:
    'TwiML App Answer URL ignores browser To/CallerId and looks up the active Ringly reservation before emitting <Dial>.',
  webhookSigningAlgorithm: 'HMAC-SHA1 base64 via twilio.validateRequest (url + sorted POST params)',
  webhookSignatureHeaders: ['x-twilio-signature'],
  supportsInbound: true,
  supportsOutbound: true,
  supportsDtmfConsent: true,
  supportsRecordPause: true,
  supportsRecordStop: true,
  supportsProviderSpendCap: true,
  supportsGeoPermissions: true,
  recordingRetentionNote:
    'Dual-channel recording via record-from-answer-dual; REST API controls Status=paused|in-progress|stopped. Never expose MediaUrl publicly.',
  callerIdRequirements: 'Twilio-owned or verified Outgoing Caller ID; A2P/STIR/SHAKEN compliance required for US.',
  marketingRestrictions: 'Voice Geo Permissions default high-risk countries to blocked (error 21421); configure per account.',
  verifiedSourceUrl: 'https://www.twilio.com/docs/voice/sdks/javascript',
  verifiedDate: '2026-12-23',
  limitations: [
    'Twilio Voice JS SDK v1.x reached End-of-Life; only v2.x is supported.',
    'Geo-permission blocks return error 21421 and must be enabled both in Ringly and Twilio Console.',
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
    username: credentials.accountSid.trim(),
    password: credentials.authToken.trim(),
  };
}

function extractAxiosError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    return data?.message || err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function parseTwilioWebhook(
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined>
): ProviderWebhookParseResult {
  const providerEventId = String(
    payload.EventSid ||
      headers['i-twilio-idempotency-token'] ||
      `${payload.CallSid || payload.RecordingSid || 'evt'}-${payload.CallStatus || payload.RecordingStatus || 'event'}-${payload.SequenceNumber || crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12)}`
  );
  const eventType = String(payload.CallStatus || payload.RecordingStatus || 'unknown');
  const rawStatus = eventType.toLowerCase();

  let callStatus: ProviderWebhookParseResult['callStatus'];
  if (rawStatus === 'queued' || rawStatus === 'initiated') callStatus = 'initiating';
  else if (rawStatus === 'ringing') callStatus = 'ringing';
  else if (rawStatus === 'in-progress' || rawStatus === 'answered') callStatus = 'connected';
  else if (rawStatus === 'completed') callStatus = 'completed';
  else if (rawStatus === 'busy' || rawStatus === 'failed' || rawStatus === 'canceled') callStatus = 'failed';
  else if (rawStatus === 'no-answer') callStatus = 'missed';

  const recRaw = String(payload.RecordingStatus || '').toLowerCase();
  let recordingStatus: ProviderWebhookParseResult['recordingStatus'];
  if (recRaw === 'in-progress') recordingStatus = 'recording';
  else if (recRaw === 'paused') recordingStatus = 'paused';
  else if (recRaw === 'completed') recordingStatus = 'completed';
  else if (recRaw === 'stopped' || recRaw === 'absent') recordingStatus = 'stopped';

  return {
    valid: true,
    providerEventId: `twilio:${providerEventId}`,
    eventType,
    reservationId: payload.reservationId ? String(payload.reservationId) : undefined,
    providerCallId: payload.CallSid ? String(payload.CallSid) : undefined,
    fromE164: payload.From ? String(payload.From) : undefined,
    toE164: payload.To ? String(payload.To) : undefined,
    callStatus,
    durationSeconds: payload.CallDuration !== undefined ? Math.max(0, Number(payload.CallDuration) || 0) : undefined,
    actualCostUsd: payload.Price !== undefined ? Math.abs(Number(payload.Price) || 0) : undefined,
    recordingId: payload.RecordingSid ? String(payload.RecordingSid) : undefined,
    recordingUrl: payload.RecordingUrl ? `${String(payload.RecordingUrl)}.wav` : undefined,
    recordingMimeType: payload.RecordingUrl ? 'audio/wav' : undefined,
    recordingDurationSeconds:
      payload.RecordingDuration !== undefined ? Math.max(0, Number(payload.RecordingDuration) || 0) : undefined,
    recordingStatus,
  };
}

export const twilioProvider: TelephonyProviderAdapter = {
  id: 'twilio',
  capability: TWILIO_CAPABILITY,
  requiredCredentialFields: [
    { key: 'accountSid', label: 'Account SID', secret: false, placeholder: 'AC...', required: true },
    { key: 'authToken', label: 'Auth Token', secret: true, placeholder: 'Twilio Auth Token', required: true },
    { key: 'apiKeySid', label: 'API Key SID', secret: false, placeholder: 'SK...', required: true },
    { key: 'apiKeySecret', label: 'API Key Secret', secret: true, placeholder: 'Least-privilege API Key Secret', required: true },
    { key: 'twimlAppSid', label: 'TwiML App SID', secret: false, placeholder: 'AP...', required: true },
  ],

  verifyWebhookSignature({ url, rawBody, params, headers, signingSecret }: ProviderWebhookVerifyInput): boolean {
    const sig = headers['x-twilio-signature'];
    if (!sig || !signingSecret) return false;
    const contentType = (headers['content-type'] || '').toLowerCase();
    // Official Twilio validation uses sorted POST form parameters for form-encoded webhooks,
    // or bodySHA256 query parameter for JSON webhooks.
    if (contentType.includes('application/x-www-form-urlencoded') || (params && Object.keys(params).length > 0)) {
      const formParams =
        params && Object.keys(params).length > 0
          ? params
          : Object.fromEntries(new URLSearchParams(rawBody).entries());
      return twilio.validateRequest(signingSecret, sig, url, formParams);
    }
    if (contentType.includes('application/json') && rawBody) {
      return twilio.validateRequestWithBody(signingSecret, sig, url, rawBody);
    }
    return twilio.validateRequest(signingSecret, sig, url, {});
  },

  parseWebhookPayload: parseTwilioWebhook,

  async verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult> {
    if (!credentials.accountSid || !credentials.authToken) {
      return { verified: false, error: 'Twilio requires Account SID and Auth Token.' };
    }
    try {
      const res = await axios.get(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}.json`,
        { auth: buildAuth(credentials), timeout: 10_000 }
      );
      const data = res.data as { friendly_name?: string; status?: string };
      return {
        verified: true,
        accountLabel: data.friendly_name || credentials.accountSid,
        capabilitiesDetected: {
          voice: Boolean(credentials.twimlAppSid && credentials.apiKeySid && credentials.apiKeySecret),
          sms: true,
          video: Boolean(credentials.apiKeySid && credentials.apiKeySecret),
          recordingPause: true,
          accountStatus: data.status || 'active',
        },
      };
    } catch (err) {
      return { verified: false, error: `Twilio verification failed: ${extractAxiosError(err)}` };
    }
  },

  async createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult> {
    if (!credentials?.accountSid || !credentials?.apiKeySid || !credentials?.apiKeySecret || !credentials?.twimlAppSid) {
      throw new Error('Twilio WebRTC requires Account SID, API Key SID, API Key Secret, and TwiML App SID.');
    }
    const identity = `ringly_${workspaceId}_${userId}`.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64);
    const { AccessToken } = twilio.jwt;
    const { VoiceGrant } = AccessToken;
    const token = new AccessToken(
      credentials.accountSid.trim(),
      credentials.apiKeySid.trim(),
      credentials.apiKeySecret.trim(),
      { identity, ttl: 300 }
    );
    const voiceGrant = new VoiceGrant({
      outgoingApplicationSid: credentials.twimlAppSid.trim(),
      incomingAllow: true,
    });
    token.addGrant(voiceGrant);
    return {
      token: token.toJwt(),
      expiresInSeconds: 300,
      pstnDirectDialAllowed: false,
      providerId: 'twilio',
      identity,
      note: 'Live Twilio Voice SDK v2 AccessToken with TwiML App VoiceGrant issued.',
    };
  },

  async initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult> {
    if (!req.credentials?.accountSid || !req.credentials?.authToken) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PROVIDER_CREDENTIALS_MISSING',
        errorMessage: 'Twilio credentials are missing. Configure them in Admin → Providers.',
      };
    }
    if (!req.webhookBaseUrl || !/^https:\/\//i.test(req.webhookBaseUrl)) {
      return {
        accepted: false,
        status: 'failed',
        errorCode: 'PUBLIC_HTTPS_WEBHOOK_REQUIRED',
        errorMessage: 'Live Twilio calling requires a public HTTPS APP_URL for TwiML Answer and Event webhooks.',
      };
    }

    const params = new URLSearchParams({
      From: req.callerIdE164,
      To: req.destinationE164,
      Url: `${req.webhookBaseUrl}/api/webhooks/twilio/answer?reservationId=${encodeURIComponent(req.reservationId)}`,
      StatusCallback: `${req.webhookBaseUrl}/api/webhooks/twilio?reservationId=${encodeURIComponent(req.reservationId)}`,
      StatusCallbackMethod: 'POST',
      TimeLimit: String(req.maxDurationSeconds),
    });
    if (req.recordEnabled) {
      params.set('Record', 'true');
      params.set(
        'RecordingStatusCallback',
        `${req.webhookBaseUrl}/api/webhooks/twilio/recording?reservationId=${encodeURIComponent(req.reservationId)}`
      );
    }

    try {
      const res = await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(req.credentials.accountSid)}/Calls.json`,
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
      };
    } catch (err) {
      const isTimeout = axios.isAxiosError(err) && (err.code === 'ECONNABORTED' || !err.response);
      return {
        accepted: false,
        status: isTimeout ? 'uncertain' : 'failed',
        errorCode: isTimeout ? 'PROVIDER_TIMEOUT' : 'TWILIO_API_ERROR',
        errorMessage: `Twilio call initiation failed: ${extractAxiosError(err)}`,
      };
    }
  },

  async terminateCall(providerCallId: string, credentials: Record<string, string> | null) {
    if (!credentials?.accountSid || !credentials?.authToken) {
      return { confirmed: false, detail: 'Twilio credentials missing.' };
    }
    try {
      const params = new URLSearchParams({ Status: 'completed' });
      await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}/Calls/${encodeURIComponent(providerCallId)}.json`,
        params.toString(),
        {
          auth: buildAuth(credentials),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10_000,
        }
      );
      return { confirmed: true, detail: `Twilio call ${providerCallId} terminated.` };
    } catch (err) {
      return { confirmed: false, detail: `Twilio terminate failed: ${extractAxiosError(err)}` };
    }
  },

  async controlRecording(
    providerCallId: string,
    controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult> {
    if (!credentials?.accountSid || !credentials?.authToken) {
      return { confirmed: false, status: 'recording', error: 'Twilio credentials missing.' };
    }
    const base = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}/Calls/${encodeURIComponent(providerCallId)}`;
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
      const targetRec = controlId || 'Twilio.CURRENT';
      const statusMap = { pause: 'paused', resume: 'in-progress', stop: 'stopped' } as const;
      const params = new URLSearchParams({ Status: statusMap[action] });
      await axios.post(`${base}/Recordings/${encodeURIComponent(targetRec)}.json`, params.toString(), {
        auth: buildAuth(credentials),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10_000,
      });
      return { confirmed: true, status: action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'recording' };
    } catch (err) {
      return { confirmed: false, status: 'recording', error: `Twilio recording ${action} failed: ${extractAxiosError(err)}` };
    }
  },

  async fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult> {
    if (!credentials?.accountSid || !credentials?.authToken) return { state: 'uncertain' };
    try {
      const res = await axios.get(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}/Calls/${encodeURIComponent(providerCallId)}.json`,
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
    const recCb = input.recordEnabled
      ? ` recordingStatusCallback="${escapeXml(`${input.webhookBaseUrl}/api/webhooks/twilio/recording?reservationId=${encodeURIComponent(input.reservationId || '')}`)}"`
      : '';
    return {
      status: 200,
      contentType: 'application/xml',
      body: `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Dial callerId="${escapeXml(input.callerIdE164)}"${recordAttr}${recCb}${timeLimit}><Number>${escapeXml(input.destinationE164)}</Number></Dial></Response>`,
    };
  },

  async fetchRecordingMedia(mediaUrl: string, credentials: Record<string, string> | null) {
    if (!credentials?.accountSid || !credentials?.authToken) {
      throw new Error('Twilio credentials missing for recording download.');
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
    if (!credentials?.accountSid || !credentials?.authToken) {
      return { accepted: false, error: 'Twilio credentials missing.' };
    }
    try {
      const params = new URLSearchParams({ From: input.from, To: input.to, Body: input.body });
      const res = await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}/Messages.json`,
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
