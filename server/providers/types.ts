import { CapabilityRegistryEntry, ProviderId } from '../database/types.ts';

export interface ProviderCredentialField {
  key: string;
  label: string;
  secret: boolean;
  placeholder: string;
  multiline?: boolean;
  required?: boolean;
}

export interface ProviderInitiateRequest {
  reservationId: string;
  callerIdE164: string;
  destinationE164: string;
  maxDurationSeconds: number;
  webhookBaseUrl: string;
  recordEnabled: boolean;
  consentAnnouncementText?: string;
  credentials: Record<string, string> | null;
}

export interface ProviderInitiateResult {
  accepted: boolean;
  providerCallId?: string;
  status: 'initiating' | 'ringing' | 'failed' | 'uncertain';
  controlId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ProviderWebhookVerifyInput {
  url: string;
  rawBody: string;
  params?: Record<string, string>;
  headers: Record<string, string | undefined>;
  signingSecret: string;
  publicKeyBase64?: string;
  apiKey?: string;
}

export interface ProviderWebhookParseResult {
  valid: boolean;
  providerEventId: string;
  eventType: string;
  reservationId?: string;
  providerCallId?: string;
  fromE164?: string;
  toE164?: string;
  callStatus?: 'initiating' | 'ringing' | 'connected' | 'completed' | 'failed' | 'missed' | 'voicemail';
  durationSeconds?: number;
  actualCostUsd?: number;
  recordingId?: string;
  recordingUrl?: string;
  recordingMimeType?: string;
  recordingDurationSeconds?: number;
  recordingStatus?: 'recording' | 'paused' | 'stopped' | 'completed';
  errorReason?: string;
}

export interface ProviderRecordingActionResult {
  confirmed: boolean;
  status: 'recording' | 'paused' | 'stopped';
  error?: string;
}

export interface ProviderCallStatusResult {
  state: 'initiating' | 'ringing' | 'active' | 'completed' | 'failed' | 'not_found' | 'uncertain';
  durationSeconds?: number;
  actualCostUsd?: number;
}

export interface ProviderVerifyResult {
  verified: boolean;
  accountLabel?: string;
  capabilitiesDetected?: Record<string, boolean | string | string[]>;
  error?: string;
}

export interface ProviderBrowserTokenResult {
  token: string;
  expiresInSeconds: number;
  pstnDirectDialAllowed: false;
  providerId: ProviderId;
  identity: string;
  spaceUrl?: string;
  note: string;
}

export interface ProviderAnswerInput {
  reservationId?: string;
  callerIdE164?: string;
  destinationE164?: string;
  maxDurationSeconds?: number;
  recordEnabled: boolean;
  consentAnnouncementText?: string;
  webhookBaseUrl: string;
  inboundGreetingText?: string;
}

export interface ProviderAnswerResponse {
  status: number;
  contentType: 'application/xml' | 'application/json';
  body: string;
}

export interface ProviderSmsResult {
  accepted: boolean;
  messageId?: string;
  error?: string;
}

export interface TelephonyProviderAdapter {
  readonly id: ProviderId;
  readonly capability: CapabilityRegistryEntry;
  readonly requiredCredentialFields: ProviderCredentialField[];
  verifyWebhookSignature(input: ProviderWebhookVerifyInput): boolean;
  parseWebhookPayload(
    payload: Record<string, unknown>,
    headers: Record<string, string | undefined>
  ): ProviderWebhookParseResult;
  verifyCredentials(credentials: Record<string, string>): Promise<ProviderVerifyResult>;
  createBrowserToken(
    userId: string,
    workspaceId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderBrowserTokenResult>;
  initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult>;
  terminateCall(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<{ confirmed: boolean; detail: string }>;
  controlRecording(
    providerCallId: string,
    controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    credentials: Record<string, string> | null
  ): Promise<ProviderRecordingActionResult>;
  fetchCallStatus(
    providerCallId: string,
    credentials: Record<string, string> | null
  ): Promise<ProviderCallStatusResult>;
  buildVoiceAnswerResponse(input: ProviderAnswerInput): ProviderAnswerResponse;
  fetchRecordingMedia(
    mediaUrl: string,
    credentials: Record<string, string> | null
  ): Promise<{ buffer: Buffer; mimeType: string }>;
  sendSms(
    input: { from: string; to: string; body: string },
    credentials: Record<string, string> | null
  ): Promise<ProviderSmsResult>;
}
