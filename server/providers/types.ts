import { CapabilityRegistryEntry, ProviderId } from '../database/types.ts';

export interface ProviderInitiateRequest {
  reservationId: string;
  callerIdE164: string;
  destinationE164: string;
  maxDurationSeconds: number;
  webhookBaseUrl: string;
  recordEnabled: boolean;
  consentAnnouncementText?: string;
  credentials: Record<string, string> | null;
  mode: 'sandbox' | 'live';
}

export interface ProviderInitiateResult {
  accepted: boolean;
  providerCallId?: string;
  status: 'initiating' | 'ringing' | 'failed' | 'uncertain';
  controlId?: string;
  errorCode?: string;
  errorMessage?: string;
  simulated?: boolean;
}

export interface ProviderWebhookVerifyInput {
  url: string;
  rawBody: string;
  headers: Record<string, string | undefined>;
  signingSecret: string;
  publicKeyBase64?: string;
}

export interface ProviderWebhookParseResult {
  valid: boolean;
  providerEventId: string;
  eventType: string;
  reservationId?: string;
  providerCallId?: string;
  callStatus?: 'initiating' | 'ringing' | 'connected' | 'completed' | 'failed' | 'missed' | 'voicemail';
  durationSeconds?: number;
  actualCostUsd?: number;
  recordingId?: string;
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

export interface TelephonyProviderAdapter {
  readonly id: ProviderId;
  readonly capability: CapabilityRegistryEntry;
  readonly requiredCredentialFields: { key: string; label: string; secret: boolean; placeholder: string }[];
  verifyWebhookSignature(input: ProviderWebhookVerifyInput): boolean;
  parseWebhookPayload(payload: Record<string, unknown>, headers: Record<string, string | undefined>): ProviderWebhookParseResult;
  createBrowserToken(userId: string, workspaceId: string, mode: 'sandbox' | 'live'): {
    token: string;
    expiresInSeconds: number;
    pstnDirectDialAllowed: false;
    note: string;
  };
  initiateServerControlledCall(req: ProviderInitiateRequest): Promise<ProviderInitiateResult>;
  terminateCall(providerCallId: string, mode: 'sandbox' | 'live'): Promise<{ confirmed: boolean; detail: string }>;
  controlRecording(
    providerCallId: string,
    controlId: string | null,
    action: 'start' | 'pause' | 'resume' | 'stop',
    mode: 'sandbox' | 'live'
  ): Promise<ProviderRecordingActionResult>;
  fetchCallStatus(providerCallId: string, mode: 'sandbox' | 'live'): Promise<ProviderCallStatusResult>;
}
