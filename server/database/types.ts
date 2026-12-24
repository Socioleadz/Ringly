export type WorkspaceType = 'INDIVIDUAL' | 'COMPANY';
export type UserRole = 'ADMIN' | 'USER';
export type UserStatus = 'ACTIVE' | 'INVITED' | 'DEACTIVATED' | 'DELETED';
export type ThemePreference = 'light' | 'dark' | 'system';

export type ProviderId = 'signalwire' | 'twilio' | 'telnyx' | 'plivo' | 'vonage';

export type ReservationState =
  | 'reserved'
  | 'initiating'
  | 'active'
  | 'uncertain'
  | 'released'
  | 'expired';

export type CallDirection = 'outbound' | 'inbound';

export type CallStatus =
  | 'authorized'
  | 'initiating'
  | 'ringing'
  | 'connected'
  | 'completed'
  | 'failed'
  | 'missed'
  | 'voicemail'
  | 'cancelled';

export type CallOutcome =
  | 'no_answer'
  | 'voicemail'
  | 'gatekeeper'
  | 'talked_no_booking'
  | 'callback'
  | 'meeting_booked'
  | 'not_interested'
  | 'no_fit'
  | 'wrong_number'
  | 'asked_not_to_call';

export type SuppressionReason =
  | 'ASKED_NOT_TO_CALL'
  | 'OPT_OUT'
  | 'LEGAL_BLOCK'
  | 'ADMIN_BLOCK';

export type RecordingConsentMethod =
  | 'dtmf_keypress'
  | 'verbal_logged'
  | 'announcement_only'
  | 'disabled';

export type ConsentStatus = 'pending' | 'granted' | 'refused' | 'not_required' | 'unknown_blocked';

export type RecordingStatus =
  | 'disabled'
  | 'awaiting_consent'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'stopped'
  | 'completed'
  | 'deleted';

export type ContactStage =
  | 'New'
  | 'Contacted'
  | 'Talked'
  | 'Follow-up'
  | 'Meeting'
  | 'Qualified'
  | 'Closed'
  | 'Not interested';

export interface WorkspaceSettings {
  recentlyContactedWindowHours: number;
  recentlyContactedCooldownEnforced: boolean;
  defaultRingTimeoutSeconds: number;
  maxCallDurationSeconds: number;
  callsPerMinuteLimit: number;
  callsPerHourLimit: number;
  callsPerDayLimit: number;
  workspaceDailySpendCapUsd: number;
  workspaceMonthlySpendCapUsd: number;
  userDailySpendCapUsd: number;
  userMonthlySpendCapUsd: number;
  callingHoursStart: string; // HH:mm in destination timezone
  callingHoursEnd: string; // HH:mm in destination timezone
  callingDays: number[]; // 0=Sun..6=Sat
  allowUsersCsvImport: boolean;
  allowUsersBulkEdit: boolean;
  allowUsersExportAssigned: boolean;
  voicemailGreetingText: string;
  incomingFallbackUserId: string | null;
  incomingFallbackQueueEnabled: boolean;
  recordingRetentionDays: number;
  personalTargetMaxPerDay: number;
  offboardingReassignToUserId: string | null;
}

export interface CompanyProfile {
  name: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  logoUrl: string;
  updatedAt: string;
  updatedByUserId: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;
  ownerUserId: string;
  outboundSuspended: boolean;
  outboundSuspendedReason: string | null;
  settings: WorkspaceSettings;
  companyProfile?: CompanyProfile;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  jobTitle: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  passwordHash: string;
  sessionVersion: number;
  themePreference: ThemePreference;
  timezone: string;
  defaultCallerIdId: string | null;
  dailyTarget: number;
  dailyMeetingTarget?: number;
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  recoveryCodeHashes: string[];
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SafeUser {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  jobTitle: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  sessionVersion: number;
  themePreference: ThemePreference;
  timezone: string;
  defaultCallerIdId: string | null;
  dailyTarget: number;
  dailyMeetingTarget?: number;
  mfaEnabled: boolean;
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: UserRole;
  tokenHash: string;
  deliveryMode: 'resend' | 'manual_link';
  deliveryStatus: 'pending' | 'sent' | 'failed' | 'accepted' | 'expired' | 'revoked';
  lastError: string | null;
  invitedByUserId: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface PasswordResetToken {
  id: string;
  workspaceId: string;
  userId: string;
  tokenHash: string;
  mode: 'resend' | 'manual_link';
  createdByUserId: string | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  workspaceId: string;
  tokenHash: string;
  sessionVersion: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface Category {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ContactNote {
  id: string;
  authorUserId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface Contact {
  id: string;
  workspaceId: string;
  company: string;
  name: string;
  jobTitle: string;
  phoneRaw: string;
  phoneE164: string;
  mobileRaw: string;
  mobileE164: string | null;
  additionalNumbers: string[];
  email: string;
  city: string;
  state: string;
  country: string; // ISO-2
  timezone: string;
  website: string;
  linkedinUrl: string;
  categoryId: string | null;
  categoryNameSnapshot?: string | null;
  stage: ContactStage;
  assignedUserId: string | null;
  sharedNotes: ContactNote[];
  lastContactedAt: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderConnection {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  displayName: string;
  mode: 'live';
  enabled: boolean;
  status: 'connected' | 'unconfigured' | 'error';
  encryptedCredentials: string | null;
  credentialFieldsConfigured: string[];
  webhookUrlPath: string;
  answerUrlPath?: string | null;
  voiceCapabilitiesJson?: Record<string, boolean | string | string[]> | null;
  providerSpendCapUsd: number | null;
  geoPermissionsConfigured: string[];
  lastVerifiedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CapabilityRegistryEntry {
  providerId: ProviderId;
  displayName: string;
  tier: 'primary' | 'core' | 'extended';
  webrtcSdk: string;
  serverControlledOutbound: string;
  webhookSigningAlgorithm: string;
  webhookSignatureHeaders: string[];
  supportsInbound: boolean;
  supportsOutbound: boolean;
  supportsDtmfConsent: boolean;
  supportsRecordPause: boolean;
  supportsRecordStop: boolean;
  supportsProviderSpendCap: boolean;
  supportsGeoPermissions: boolean;
  recordingRetentionNote: string;
  callerIdRequirements: string;
  marketingRestrictions: string;
  verifiedSourceUrl: string;
  verifiedDate: string;
  limitations: string[];
}

export interface CallerIdNumber {
  id: string;
  workspaceId: string;
  providerConnectionId: string;
  providerId: ProviderId;
  phoneE164: string;
  label: string;
  country: string; // ISO-2
  numberType: 'local' | 'toll_free' | 'mobile' | 'national';
  providerNumberSid?: string | null;
  webhookConfigured?: boolean;
  voiceCapabilitiesJson?: Record<string, boolean | string | string[]> | null;
  inboundCapable: boolean;
  outboundCapable: boolean;
  approvedForOutbound: boolean;
  approvedByUserId: string | null;
  approvedAt: string | null;
  status: 'active' | 'pending_approval' | 'suspended';
  assignedUserIds: string[];
  isSharedPool: boolean;
  permittedCountries: string[]; // ISO-2 destination codes allowed by Ringly policy
  providerPermittedCountries: string[]; // ISO-2 allowed at provider account level
  rateVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SuppressionEntry {
  id: string;
  workspaceId: string;
  phoneE164: string;
  reason: SuppressionReason;
  note: string;
  addedByUserId: string;
  addedByName: string;
  externalLegalBlock: boolean;
  active: boolean;
  removedByUserId: string | null;
  removedReason: string | null;
  removedAt: string | null;
  createdAt: string;
}

export interface RecordingPolicy {
  id: string;
  workspaceId: string;
  jurisdiction: string; // e.g., 'US-ONE-PARTY', 'US-TWO-PARTY', 'CA', 'GB', 'DE', 'AU', 'IN', 'AE', 'DEFAULT'
  label: string;
  version: number;
  consentMethod: RecordingConsentMethod;
  announcementText: string;
  enabled: boolean;
  legalApprovalNote: string;
  updatedAt: string;
}

export interface Reservation {
  id: string;
  workspaceId: string;
  userId: string;
  callerIdId: string;
  providerConnectionId: string;
  providerId: ProviderId;
  contactId: string | null;
  destinationE164: string;
  destinationCountry: string;
  state: ReservationState;
  estimatedRatePerMinuteUsd: number;
  maxDurationSeconds: number;
  heldAmountUsd: number;
  actualCostUsd: number | null;
  providerCallId: string | null;
  callId: string | null;
  expiresAt: string;
  initiatingAt: string | null;
  activatedAt: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsentRecord {
  id: string;
  jurisdiction: string;
  policyVersion: number;
  method: RecordingConsentMethod;
  announcementId: string | null;
  announcementPlayed: boolean;
  announcementPlayedAt: string | null;
  consentStatus: ConsentStatus;
  consentAt: string | null;
  confirmedBy: string | null;
  dtmfDigit: string | null;
  recordingStartedAt: string | null;
  recordingStoppedAt: string | null;
}

export interface RecordingSegment {
  id: string;
  index: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  startedAt: string;
  endedAt: string;
}

export interface RecordingEvent {
  type: 'start' | 'pause' | 'resume' | 'stop' | 'consent_granted' | 'consent_refused';
  at: string;
  detail?: string;
}

export interface CallRecording {
  id: string;
  providerRecordingId: string | null;
  controlId: string | null;
  status: RecordingStatus;
  durationSeconds: number;
  format: 'mp3' | 'wav' | 'webm';
  channels: 'dual' | 'mono';
  hasRealAudio?: boolean;
  startedAt?: string | null;
  segments?: RecordingSegment[];
  events?: RecordingEvent[];
  retentionExpiresAt: string;
  createdAt: string;
  stoppedConfirmedAt: string | null;
  deletedAt: string | null;
}

export interface CallStatusHistoryEntry {
  status: string;
  source: 'backend' | 'webhook' | 'reconciliation' | 'admin';
  providerEventId?: string;
  detail?: string;
  at: string;
}

export interface CallRecord {
  id: string;
  workspaceId: string;
  reservationId: string | null;
  direction: CallDirection;
  userId: string;
  userName: string;
  userNameSnapshot?: string;
  contactId: string | null;
  contactName: string;
  contactNameSnapshot?: string;
  companyName: string;
  companyNameSnapshot?: string;
  categoryId: string | null;
  categoryNameSnapshot?: string | null;
  callerIdId: string;
  callerIdE164: string;
  providerId: ProviderId;
  providerConnectionId: string;
  providerCallId: string | null;
  destinationE164: string;
  destinationCountry: string;
  status: CallStatus;
  statusHistory: CallStatusHistoryEntry[];
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  outcome: CallOutcome | null;
  privateNotes: string;
  estimatedRatePerMinuteUsd: number;
  heldAmountUsd: number;
  actualCostUsd: number | null;
  billedReconciled: boolean;
  recording: CallRecording | null;
  consent: ConsentRecord | null;
  callbackRoutingReason?: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoicemailRecord {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  callerIdId: string;
  callerIdE164: string;
  fromE164: string;
  contactId: string | null;
  contactName: string;
  routedUserId: string | null;
  routingReason: string;
  durationSeconds: number;
  transcript: string;
  listened: boolean;
  createdAt: string;
}

export interface WebhookEventLog {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  providerEventId: string;
  eventType: string;
  direction?: string | null;
  contentType?: string | null;
  signatureValid: boolean;
  deduplicated: boolean;
  applied: boolean;
  rejectedReason: string | null;
  callId: string | null;
  reservationId: string | null;
  receivedAt: string;
}

export interface FollowUp {
  id: string;
  workspaceId: string;
  userId: string;
  contactId: string | null;
  contactName: string;
  companyName: string;
  phoneE164: string;
  callId: string | null;
  categoryId?: string | null;
  categoryNameSnapshot?: string | null;
  ownerNameSnapshot?: string;
  title: string;
  outcomeTrigger: CallOutcome | null;
  dueAt: string;
  timezone: string;
  status: 'pending' | 'completed' | 'rescheduled' | 'cancelled';
  notes: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReminderType =
  | 'personal_followup'
  | 'callback'
  | 'task'
  | 'target_goal'
  | 'activity'
  | 'custom';

export interface Reminder {
  id: string;
  workspaceId: string;
  ownerUserId: string;
  title: string;
  notes: string;
  type: ReminderType;
  dueAt: string;
  timezone: string;
  status: 'pending' | 'completed';
  contactId: string | null;
  contactNameSnapshot: string | null;
  completedAt: string | null;
  notifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CallScriptSection {
  title: string;
  content: string;
  prompts: string[];
}

export interface CallScript {
  id: string;
  workspaceId: string;
  ownerUserId: string;
  title: string;
  categoryId: string | null;
  opening: string;
  sections: CallScriptSection[];
  objections: { trigger: string; response: string }[];
  closing: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TargetRecord {
  id: string;
  workspaceId: string;
  scope: 'team' | 'user';
  userId: string | null;
  period: 'daily' | 'weekly' | 'monthly';
  callTarget: number;
  meetingTarget: number;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  userId: string;
  event: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  resourceType?: string;
  resourceId?: string;
  dedupeKey?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  workspaceId: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, string | number | boolean | null | string[]>;
  requestContext: string;
  createdAt: string;
}

export interface JobRunLog {
  id: string;
  jobName: string;
  status: 'ok' | 'error';
  processedCount: number;
  detail: string;
  ranAt: string;
}

export interface RinglyDatabase {
  workspaces: Workspace[];
  users: User[];
  invitations: Invitation[];
  passwordResetTokens: PasswordResetToken[];
  refreshTokens: RefreshTokenRecord[];
  categories: Category[];
  contacts: Contact[];
  providerConnections: ProviderConnection[];
  callerIds: CallerIdNumber[];
  suppressionEntries: SuppressionEntry[];
  recordingPolicies: RecordingPolicy[];
  reservations: Reservation[];
  calls: CallRecord[];
  voicemails: VoicemailRecord[];
  webhookEvents: WebhookEventLog[];
  followUps: FollowUp[];
  reminders: Reminder[];
  scripts: CallScript[];
  targets: TargetRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLog[];
  jobRuns: JobRunLog[];
}
