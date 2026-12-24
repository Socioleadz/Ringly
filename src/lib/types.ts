export type WorkspaceType = 'INDIVIDUAL' | 'COMPANY';
export type UserRole = 'ADMIN' | 'USER';
export type ThemePreference = 'light' | 'dark' | 'system';
export type ProviderId = 'signalwire' | 'twilio' | 'telnyx' | 'plivo' | 'vonage';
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

export type ContactStage =
  | 'New'
  | 'Contacted'
  | 'Talked'
  | 'Follow-up'
  | 'Meeting'
  | 'Qualified'
  | 'Closed'
  | 'Not interested';

export interface SafeUser {
  id: string;
  workspaceId?: string;
  email?: string;
  name: string;
  jobTitle: string;
  role: UserRole;
  status: string;
  emailVerified?: boolean;
  themePreference?: ThemePreference;
  timezone?: string;
  defaultCallerIdId?: string | null;
  dailyTarget?: number;
  dailyMeetingTarget?: number;
  mfaEnabled?: boolean;
  notificationsEnabled?: boolean;
}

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
  callingHoursStart: string;
  callingHoursEnd: string;
  callingDays: number[];
  allowUsersCsvImport: boolean;
  allowUsersBulkEdit: boolean;
  allowUsersExportAssigned: boolean;
  voicemailGreetingText: string;
  incomingFallbackUserId: string | null;
  incomingFallbackQueueEnabled: boolean;
  recordingRetentionDays: number;
  personalTargetMaxPerDay: number;
}

export interface CompanyProfile {
  name: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  logoUrl: string;
  updatedAt?: string;
  updatedByUserId?: string | null;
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
}

export interface CallerIdView {
  id: string;
  providerConnectionId: string;
  providerId: ProviderId;
  phoneE164: string;
  label: string;
  country: string;
  numberType: string;
  inboundCapable: boolean;
  outboundCapable: boolean;
  approvedForOutbound: boolean;
  status: string;
  assignedUserIds: string[];
  isSharedPool: boolean;
  permittedCountries: string[];
  providerPermittedCountries: string[];
  availability: 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE';
  activeReservation: {
    id: string;
    state: string;
    reservedByName: string;
    reservedBySelf: boolean;
    expiresAt: string;
  } | null;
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
  company: string;
  name: string;
  jobTitle: string;
  phoneRaw: string;
  phoneE164: string;
  email: string;
  city: string;
  state: string;
  country: string;
  timezone: string;
  website: string;
  linkedinUrl: string;
  categoryId: string | null;
  categoryNameSnapshot?: string | null;
  stage: ContactStage;
  assignedUserId: string | null;
  sharedNotes: ContactNote[];
  lastContactedAt: string | null;
}

export interface Category {
  id: string;
  name: string;
  description: string;
}

export interface SuppressionEntry {
  id: string;
  phoneE164: string;
  reason: string;
  note: string;
  addedByName: string;
  externalLegalBlock: boolean;
  active: boolean;
  createdAt: string;
}

export interface RecordingPolicy {
  id: string;
  jurisdiction: string;
  label: string;
  version: number;
  consentMethod: 'dtmf_keypress' | 'verbal_logged' | 'announcement_only' | 'disabled';
  announcementText: string;
  enabled: boolean;
  legalApprovalNote: string;
  updatedAt: string;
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
  streamUrl?: string;
  downloadUrl?: string;
}

export interface RecordingEvent {
  type: 'start' | 'pause' | 'resume' | 'stop' | 'consent_granted' | 'consent_refused';
  at: string;
  detail?: string;
}

export interface CallRecord {
  id: string;
  reservationId: string | null;
  direction: 'outbound' | 'inbound';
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
  destinationE164: string;
  destinationCountry: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  outcome: CallOutcome | null;
  privateNotes: string;
  heldAmountUsd: number;
  actualCostUsd: number | null;
  callbackRoutingReason?: string | null;
  recording: {
    id: string;
    controlId: string | null;
    status: string;
    durationSeconds: number;
    format: string;
    channels: string;
    hasRealAudio?: boolean;
    startedAt?: string | null;
    segments?: RecordingSegment[];
    events?: RecordingEvent[];
    stoppedConfirmedAt: string | null;
  } | null;
  consent: {
    jurisdiction: string;
    policyVersion: number;
    method: string;
    announcementPlayed: boolean;
    consentStatus: string;
    confirmedBy: string | null;
    dtmfDigit: string | null;
    recordingStartedAt: string | null;
    recordingStoppedAt: string | null;
  } | null;
}

export interface FollowUp {
  id: string;
  userId: string;
  ownerNameSnapshot?: string;
  contactId: string | null;
  contactName: string;
  companyName: string;
  phoneE164: string;
  categoryId?: string | null;
  categoryNameSnapshot?: string | null;
  title: string;
  outcomeTrigger: CallOutcome | null;
  dueAt: string;
  timezone: string;
  status: 'pending' | 'completed' | 'rescheduled' | 'cancelled';
  notes: string;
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

export interface VoicemailRecord {
  id: string;
  providerId: ProviderId;
  callerIdE164: string;
  fromE164: string;
  contactName: string;
  routingReason: string;
  durationSeconds: number;
  transcript: string;
  listened: boolean;
  createdAt: string;
}

export interface CallScript {
  id: string;
  ownerUserId?: string;
  title: string;
  categoryId: string | null;
  opening: string;
  sections: { title: string; content: string; prompts: string[] }[];
  objections: { trigger: string; response: string }[];
  closing: string;
}

export interface TargetRecord {
  id: string;
  scope: 'team' | 'user';
  userId: string | null;
  period: string;
  callTarget: number;
  meetingTarget: number;
}

export interface NotificationRecord {
  id: string;
  event: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
}

export interface ProviderCredentialField {
  key: string;
  label: string;
  secret: boolean;
  placeholder: string;
  multiline?: boolean;
  required?: boolean;
}

export interface ProviderView {
  id: string;
  providerId: ProviderId;
  displayName: string;
  mode: 'live';
  enabled: boolean;
  status: 'connected' | 'unconfigured' | 'error';
  hasCredentials: boolean;
  credentialFieldsConfigured: string[];
  requiredCredentialFields?: ProviderCredentialField[];
  webhookUrlPath: string;
  answerUrlPath?: string | null;
  voiceCapabilitiesJson?: Record<string, boolean | string | string[]> | null;
  providerSpendCapUsd: number | null;
  geoPermissionsConfigured: string[];
  lastVerifiedAt: string | null;
  lastError?: string | null;
}

export interface CapabilityEntry {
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

export interface AuditLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ReservationView {
  id: string;
  userId: string;
  callerIdId: string;
  providerId: ProviderId;
  destinationE164: string;
  state: string;
  heldAmountUsd: number;
  expiresAt: string;
  releaseReason: string | null;
  createdAt: string;
}

export interface InvitationView {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  deliveryMode: string;
  deliveryStatus: string;
  expiresAt: string;
  createdAt: string;
}

export interface BootstrapPayload {
  user: SafeUser;
  workspace: Workspace;
  company: CompanyProfile;
  users: SafeUser[];
  callerIds: CallerIdView[];
  contacts: Contact[];
  categories: Category[];
  scripts: CallScript[];
  suppression: SuppressionEntry[];
  calls: CallRecord[];
  followUps: FollowUp[];
  reminders: Reminder[];
  voicemails: VoicemailRecord[];
  notifications: NotificationRecord[];
  targets: TargetRecord[];
  providers: ProviderView[];
  capabilities: CapabilityEntry[];
  rates: Record<string, { country: string; ratePerMinuteUsd: number; label: string; legalNote: string }>;
  recordingPolicies: RecordingPolicy[];
  reservations: ReservationView[];
  auditLogs: AuditLog[];
  invitations: InvitationView[];
  email: { configured: boolean; mode: 'resend' | 'manual_link' };
}

export type AppRoute =
  | 'today'
  | 'dialer'
  | 'contacts'
  | 'history'
  | 'followups'
  | 'reminders'
  | 'scripts'
  | 'analytics'
  | 'providers'
  | 'compliance'
  | 'team'
  | 'company'
  | 'settings';

export type AuthRoute = 'login' | 'setup' | 'forgot-password' | 'invite' | 'reset-password';
