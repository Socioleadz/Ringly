import crypto from 'crypto';
import type {
  CompanyProfile,
  ProviderConnection,
  RecordingPolicy,
  RinglyDatabase,
  SafeUser,
  User,
  Workspace,
  WorkspaceSettings,
} from './types.ts';

export function defaultCompanyProfile(name = 'My Company', updatedByUserId: string | null = null): CompanyProfile {
  return {
    name,
    address: '',
    email: '',
    phone: '',
    website: '',
    logoUrl: '',
    updatedAt: new Date().toISOString(),
    updatedByUserId,
  };
}

export function getWorkspaceCompanyProfile(ws: Workspace): CompanyProfile {
  if (ws.companyProfile && ws.companyProfile.name) {
    return ws.companyProfile;
  }
  return defaultCompanyProfile(ws.name, ws.ownerUserId);
}

export function defaultWorkspaceSettings(): WorkspaceSettings {
  return {
    recentlyContactedWindowHours: 48,
    recentlyContactedCooldownEnforced: false,
    defaultRingTimeoutSeconds: 30,
    maxCallDurationSeconds: 900,
    callsPerMinuteLimit: 4,
    callsPerHourLimit: 60,
    callsPerDayLimit: 250,
    workspaceDailySpendCapUsd: 25.0,
    workspaceMonthlySpendCapUsd: 350.0,
    userDailySpendCapUsd: 10.0,
    userMonthlySpendCapUsd: 120.0,
    callingHoursStart: '00:00',
    callingHoursEnd: '23:59',
    callingDays: [0, 1, 2, 3, 4, 5, 6],
    allowUsersCsvImport: false,
    allowUsersBulkEdit: false,
    allowUsersExportAssigned: false,
    voicemailGreetingText:
      'Thank you for calling. No one is available to take your call right now. Please leave your name, number, and message after the tone.',
    incomingFallbackUserId: null,
    incomingFallbackQueueEnabled: true,
    recordingRetentionDays: 90,
    personalTargetMaxPerDay: 80,
    offboardingReassignToUserId: null,
  };
}

export function createEmptyDb(): RinglyDatabase {
  return {
    workspaces: [],
    users: [],
    invitations: [],
    passwordResetTokens: [],
    refreshTokens: [],
    categories: [],
    contacts: [],
    providerConnections: [],
    callerIds: [],
    suppressionEntries: [],
    recordingPolicies: [],
    reservations: [],
    calls: [],
    voicemails: [],
    webhookEvents: [],
    followUps: [],
    reminders: [],
    scripts: [],
    targets: [],
    notifications: [],
    auditLogs: [],
    jobRuns: [],
  };
}

export function createDefaultRecordingPolicies(workspaceId: string): RecordingPolicy[] {
  const now = new Date().toISOString();
  return [
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'US-ONE-PARTY',
      label: 'United States (One-Party Consent States)',
      version: 1,
      consentMethod: 'announcement_only',
      announcementText: 'This call may be recorded for quality and training purposes.',
      enabled: true,
      legalApprovalNote: 'Default template — obtain legal review before production.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'US-TWO-PARTY',
      label: 'United States (All-Party Consent States: CA, FL, IL, MA, WA, PA, MD, CT)',
      version: 1,
      consentMethod: 'dtmf_keypress',
      announcementText: 'This call will be recorded. Press 1 to consent and continue, or 2 to decline recording.',
      enabled: true,
      legalApprovalNote: 'Explicit affirmative consent required prior to recording.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'CA',
      label: 'Canada (PIPEDA / Provincial)',
      version: 1,
      consentMethod: 'verbal_logged',
      announcementText: 'This call is recorded for quality assurance. Do I have your permission to continue recording?',
      enabled: true,
      legalApprovalNote: 'Salesperson logs verbal confirmation or stops recording.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'GB',
      label: 'United Kingdom (UK GDPR)',
      version: 1,
      consentMethod: 'announcement_only',
      announcementText: 'This call may be recorded for quality, compliance, and training purposes.',
      enabled: true,
      legalApprovalNote: 'Inform caller prior to recording; honor opt-out immediately.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'DE',
      label: 'Germany (GDPR / Strict All-Party)',
      version: 1,
      consentMethod: 'dtmf_keypress',
      announcementText: 'Dieser Anruf wird zu Qualitätszwecken aufgezeichnet. Drücken Sie die 1 zur Zustimmung.',
      enabled: true,
      legalApprovalNote: 'Express opt-in required; refusal blocks recording strictly.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'AU',
      label: 'Australia (Privacy Act)',
      version: 1,
      consentMethod: 'announcement_only',
      announcementText: 'Please note this call may be recorded for quality and training purposes.',
      enabled: true,
      legalApprovalNote: 'Verify state-level listening devices acts before production.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'IN',
      label: 'India (Disabled Until Legal Approval)',
      version: 1,
      consentMethod: 'disabled',
      announcementText: '',
      enabled: false,
      legalApprovalNote: 'TRAI / local legal approval required before enabling calls or recording.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'AE',
      label: 'United Arab Emirates (Disabled Until Legal Approval)',
      version: 1,
      consentMethod: 'disabled',
      announcementText: '',
      enabled: false,
      legalApprovalNote: 'TDRA VoIP licensing and legal approval required before enabling.',
      updatedAt: now,
    },
    {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      jurisdiction: 'DEFAULT',
      label: 'Unknown / Unverified Jurisdiction',
      version: 1,
      consentMethod: 'disabled',
      announcementText: '',
      enabled: false,
      legalApprovalNote: 'Fail-closed policy: recording never starts for unknown jurisdictions.',
      updatedAt: now,
    },
  ];
}

export function createDefaultProviderConnections(workspaceId: string): ProviderConnection[] {
  const now = new Date().toISOString();
  const defs: Array<{ providerId: ProviderConnection['providerId']; displayName: string; enabled: boolean }> = [
    { providerId: 'signalwire', displayName: 'SignalWire (Primary)', enabled: true },
    { providerId: 'twilio', displayName: 'Twilio Voice', enabled: true },
    { providerId: 'telnyx', displayName: 'Telnyx Call Control v2', enabled: true },
    { providerId: 'plivo', displayName: 'Plivo Voice API', enabled: true },
    { providerId: 'vonage', displayName: 'Vonage Voice API', enabled: true },
  ];
  return defs.map((d) => ({
    id: `prov_${workspaceId.slice(0, 6)}_${d.providerId}`,
    workspaceId,
    providerId: d.providerId,
    displayName: d.displayName,
    mode: 'live',
    enabled: d.enabled,
    status: 'unconfigured',
    encryptedCredentials: null,
    credentialFieldsConfigured: [],
    webhookUrlPath: `/api/webhooks/${d.providerId}`,
    answerUrlPath: `/api/webhooks/${d.providerId}/answer`,
    voiceCapabilitiesJson: null,
    providerSpendCapUsd: null,
    geoPermissionsConfigured: ['US', 'CA', 'GB', 'AU', 'DE'],
    lastVerifiedAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  }));
}

export function toSafeUser(u: User): SafeUser {
  return {
    id: u.id,
    workspaceId: u.workspaceId,
    email: u.email,
    name: u.name,
    jobTitle: u.jobTitle,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    sessionVersion: u.sessionVersion,
    themePreference: u.themePreference,
    timezone: u.timezone,
    defaultCallerIdId: u.defaultCallerIdId,
    dailyTarget: u.dailyTarget,
    dailyMeetingTarget: u.dailyMeetingTarget ?? 3,
    mfaEnabled: u.mfaEnabled,
    notificationsEnabled: u.notificationsEnabled,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}
