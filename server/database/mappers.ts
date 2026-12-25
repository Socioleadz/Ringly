import { Prisma } from '@prisma/client';
import type {
  AuditLog,
  CallerIdNumber,
  CallOutcome,
  CallRecord,
  CallRecording,
  CallScript,
  CallScriptSection,
  CallStatus,
  CallStatusHistoryEntry,
  Category,
  CompanyProfile,
  ConsentRecord,
  Contact,
  ContactNote,
  ContactStage,
  FollowUp,
  Invitation,
  JobRunLog,
  NotificationRecord,
  PasswordResetToken,
  ProviderConnection,
  ProviderId,
  RecordingPolicy,
  RefreshTokenRecord,
  Reminder,
  ReminderType,
  Reservation,
  ReservationState,
  SuppressionEntry,
  SuppressionReason,
  TargetRecord,
  ThemePreference,
  User,
  VoicemailRecord,
  WebhookEventLog,
  Workspace,
  WorkspaceSettings,
} from './types.ts';
import { defaultCompanyProfile, defaultWorkspaceSettings } from './defaults.ts';

export type PrismaTx = Prisma.TransactionClient;

export const toIso = (d: Date | string | null | undefined): string =>
  d instanceof Date ? d.toISOString() : d ? new Date(d).toISOString() : new Date().toISOString();

export const toIsoOrNull = (d: Date | string | null | undefined): string | null =>
  d ? (d instanceof Date ? d.toISOString() : new Date(d).toISOString()) : null;

export const toDate = (s: string | Date): Date => (s instanceof Date ? s : new Date(s));

export const toDateOrNull = (s: string | Date | null | undefined): Date | null =>
  s ? (s instanceof Date ? s : new Date(s)) : null;

export const toNum = (v: unknown, fallback = 0): number => {
  if (v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const toNumOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const asJson = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

export const asNullableJson = (v: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  v === null || v === undefined ? Prisma.JsonNull : (v as Prisma.InputJsonValue);

export function mapWorkspaceRow(w: {
  id: string;
  name: string;
  type: 'INDIVIDUAL' | 'COMPANY';
  ownerUserId: string | null;
  outboundSuspended: boolean;
  outboundSuspendedReason: string | null;
  settingsJson: unknown;
  companyProfileJson: unknown;
  createdAt: Date | string;
  updatedAt: Date | string;
}): Workspace {
  return {
    id: w.id,
    name: w.name,
    type: w.type,
    ownerUserId: w.ownerUserId || '',
    outboundSuspended: w.outboundSuspended,
    outboundSuspendedReason: w.outboundSuspendedReason,
    settings: (w.settingsJson as unknown as WorkspaceSettings) || defaultWorkspaceSettings(),
    companyProfile:
      (w.companyProfileJson as unknown as CompanyProfile | null) ||
      defaultCompanyProfile(w.name, w.ownerUserId),
    createdAt: toIso(w.createdAt),
    updatedAt: toIso(w.updatedAt),
  };
}

export function mapUserRow(u: {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  jobTitle: string;
  role: 'ADMIN' | 'USER';
  status: 'ACTIVE' | 'INVITED' | 'DEACTIVATED' | 'DELETED';
  emailVerified: boolean;
  passwordHash: string;
  sessionVersion: number;
  themePreference: string;
  timezone: string;
  defaultCallerIdId: string | null;
  dailyTarget: number;
  dailyMeetingTarget: number;
  mfaEnabled: boolean;
  mfaSecretEncrypted: string | null;
  recoveryCodeHashes: string[];
  notificationsEnabled: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt: Date | string | null;
}): User {
  return {
    id: u.id,
    workspaceId: u.workspaceId,
    email: u.email,
    name: u.name,
    jobTitle: u.jobTitle,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    passwordHash: u.passwordHash,
    sessionVersion: u.sessionVersion,
    themePreference: (u.themePreference === 'light' || u.themePreference === 'dark'
      ? u.themePreference
      : 'system') as ThemePreference,
    timezone: u.timezone,
    defaultCallerIdId: u.defaultCallerIdId,
    dailyTarget: u.dailyTarget,
    dailyMeetingTarget: u.dailyMeetingTarget,
    mfaEnabled: u.mfaEnabled,
    mfaSecretEncrypted: u.mfaSecretEncrypted,
    recoveryCodeHashes: u.recoveryCodeHashes || [],
    notificationsEnabled: u.notificationsEnabled,
    createdAt: toIso(u.createdAt),
    updatedAt: toIso(u.updatedAt),
    deletedAt: toIsoOrNull(u.deletedAt),
  };
}

export function mapInvitationRow(i: {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'USER';
  tokenHash: string;
  deliveryMode: string;
  deliveryStatus: string;
  lastError: string | null;
  invitedById: string;
  expiresAt: Date | string;
  usedAt: Date | string | null;
  createdAt: Date | string;
}): Invitation {
  return {
    id: i.id,
    workspaceId: i.workspaceId,
    email: i.email,
    name: i.name,
    role: i.role,
    tokenHash: i.tokenHash,
    deliveryMode: i.deliveryMode === 'resend' ? 'resend' : 'manual_link',
    deliveryStatus: i.deliveryStatus as Invitation['deliveryStatus'],
    lastError: i.lastError,
    invitedByUserId: i.invitedById,
    expiresAt: toIso(i.expiresAt),
    usedAt: toIsoOrNull(i.usedAt),
    createdAt: toIso(i.createdAt),
  };
}

export function mapPasswordResetTokenRow(t: {
  id: string;
  workspaceId: string;
  userId: string;
  tokenHash: string;
  mode: string;
  createdByUserId: string | null;
  expiresAt: Date | string;
  usedAt: Date | string | null;
  createdAt: Date | string;
}): PasswordResetToken {
  return {
    id: t.id,
    workspaceId: t.workspaceId,
    userId: t.userId,
    tokenHash: t.tokenHash,
    mode: t.mode === 'resend' ? 'resend' : 'manual_link',
    createdByUserId: t.createdByUserId,
    expiresAt: toIso(t.expiresAt),
    usedAt: toIsoOrNull(t.usedAt),
    createdAt: toIso(t.createdAt),
  };
}

export function mapRefreshTokenRow(t: {
  id: string;
  userId: string;
  workspaceId: string;
  tokenHash: string;
  sessionVersion: number;
  expiresAt: Date | string;
  revokedAt: Date | string | null;
  createdAt: Date | string;
}): RefreshTokenRecord {
  return {
    id: t.id,
    userId: t.userId,
    workspaceId: t.workspaceId,
    tokenHash: t.tokenHash,
    sessionVersion: t.sessionVersion,
    expiresAt: toIso(t.expiresAt),
    revokedAt: toIsoOrNull(t.revokedAt),
    createdAt: toIso(t.createdAt),
  };
}

export function mapCategoryRow(c: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  archived: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}): Category {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    name: c.name,
    description: c.description,
    archived: c.archived,
    createdAt: toIso(c.createdAt),
    updatedAt: toIso(c.updatedAt),
  };
}

export function mapContactRow(c: {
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
  country: string;
  timezone: string;
  website: string;
  linkedinUrl: string;
  categoryId: string | null;
  categoryNameSnapshot: string | null;
  stage: string;
  assignedUserId: string | null;
  sharedNotesJson: unknown;
  lastContactedAt: Date | string | null;
  archived: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}): Contact {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    company: c.company,
    name: c.name,
    jobTitle: c.jobTitle,
    phoneRaw: c.phoneRaw,
    phoneE164: c.phoneE164,
    mobileRaw: c.mobileRaw,
    mobileE164: c.mobileE164,
    additionalNumbers: c.additionalNumbers || [],
    email: c.email,
    city: c.city,
    state: c.state,
    country: c.country,
    timezone: c.timezone,
    website: c.website,
    linkedinUrl: c.linkedinUrl,
    categoryId: c.categoryId,
    categoryNameSnapshot: c.categoryNameSnapshot,
    stage: c.stage as ContactStage,
    assignedUserId: c.assignedUserId,
    sharedNotes: Array.isArray(c.sharedNotesJson) ? (c.sharedNotesJson as unknown as ContactNote[]) : [],
    lastContactedAt: toIsoOrNull(c.lastContactedAt),
    archived: c.archived,
    createdAt: toIso(c.createdAt),
    updatedAt: toIso(c.updatedAt),
  };
}

export function mapProviderConnectionRow(p: {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  displayName: string;
  mode: string;
  enabled: boolean;
  status: string;
  encryptedCredentials: string | null;
  credentialFieldsConfigured: string[];
  webhookUrlPath: string;
  answerUrlPath: string | null;
  voiceCapabilitiesJson: unknown;
  providerSpendCapUsd: unknown;
  geoPermissionsConfigured: string[];
  lastVerifiedAt: Date | string | null;
  lastError: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): ProviderConnection {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    providerId: p.providerId,
    displayName: p.displayName,
    mode: 'live',
    enabled: p.enabled,
    status: p.status as ProviderConnection['status'],
    encryptedCredentials: p.encryptedCredentials,
    credentialFieldsConfigured: p.credentialFieldsConfigured || [],
    webhookUrlPath: p.webhookUrlPath,
    answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
    voiceCapabilitiesJson:
      (p.voiceCapabilitiesJson as Record<string, boolean | string | string[]> | null) ?? null,
    providerSpendCapUsd: toNumOrNull(p.providerSpendCapUsd),
    geoPermissionsConfigured: p.geoPermissionsConfigured || [],
    lastVerifiedAt: toIsoOrNull(p.lastVerifiedAt),
    lastError: p.lastError,
    createdAt: toIso(p.createdAt),
    updatedAt: toIso(p.updatedAt),
  };
}

export function mapCallerIdRow(c: {
  id: string;
  workspaceId: string;
  providerConnectionId: string;
  providerId: ProviderId;
  phoneE164: string;
  label: string;
  country: string;
  numberType: string;
  providerNumberSid: string | null;
  webhookConfigured: boolean;
  voiceCapabilitiesJson: unknown;
  inboundCapable: boolean;
  outboundCapable: boolean;
  approvedForOutbound: boolean;
  approvedByUserId: string | null;
  approvedAt: Date | string | null;
  status: string;
  assignedUserIds: string[];
  isSharedPool: boolean;
  permittedCountries: string[];
  providerPermittedCountries: string[];
  rateVerified: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}): CallerIdNumber {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    providerConnectionId: c.providerConnectionId,
    providerId: c.providerId,
    phoneE164: c.phoneE164,
    label: c.label,
    country: c.country,
    numberType: c.numberType as CallerIdNumber['numberType'],
    providerNumberSid: c.providerNumberSid ?? null,
    webhookConfigured: c.webhookConfigured ?? false,
    voiceCapabilitiesJson:
      (c.voiceCapabilitiesJson as Record<string, boolean | string | string[]> | null) ?? null,
    inboundCapable: c.inboundCapable,
    outboundCapable: c.outboundCapable,
    approvedForOutbound: c.approvedForOutbound,
    approvedByUserId: c.approvedByUserId,
    approvedAt: toIsoOrNull(c.approvedAt),
    status: c.status as CallerIdNumber['status'],
    assignedUserIds: c.assignedUserIds || [],
    isSharedPool: c.isSharedPool,
    permittedCountries: c.permittedCountries || [],
    providerPermittedCountries: c.providerPermittedCountries || [],
    rateVerified: c.rateVerified,
    createdAt: toIso(c.createdAt),
    updatedAt: toIso(c.updatedAt),
  };
}

export function mapSuppressionEntryRow(s: {
  id: string;
  workspaceId: string;
  phoneE164: string;
  reason: string;
  note: string;
  addedByUserId: string;
  addedByName: string;
  externalLegalBlock: boolean;
  active: boolean;
  removedByUserId: string | null;
  removedReason: string | null;
  removedAt: Date | string | null;
  createdAt: Date | string;
}): SuppressionEntry {
  return {
    id: s.id,
    workspaceId: s.workspaceId,
    phoneE164: s.phoneE164,
    reason: s.reason as SuppressionReason,
    note: s.note,
    addedByUserId: s.addedByUserId,
    addedByName: s.addedByName,
    externalLegalBlock: s.externalLegalBlock,
    active: s.active,
    removedByUserId: s.removedByUserId,
    removedReason: s.removedReason,
    removedAt: toIsoOrNull(s.removedAt),
    createdAt: toIso(s.createdAt),
  };
}

export function mapRecordingPolicyRow(p: {
  id: string;
  workspaceId: string;
  jurisdiction: string;
  label: string;
  version: number;
  consentMethod: string;
  announcementText: string;
  enabled: boolean;
  legalApprovalNote: string;
  updatedAt: Date | string;
}): RecordingPolicy {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    jurisdiction: p.jurisdiction,
    label: p.label,
    version: p.version,
    consentMethod: p.consentMethod as RecordingPolicy['consentMethod'],
    announcementText: p.announcementText,
    enabled: p.enabled,
    legalApprovalNote: p.legalApprovalNote,
    updatedAt: toIso(p.updatedAt),
  };
}

export function mapReservationRow(r: {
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
  estimatedRatePerMinuteUsd: unknown;
  maxDurationSeconds: number;
  heldAmountUsd: unknown;
  actualCostUsd: unknown;
  providerCallId: string | null;
  callId: string | null;
  expiresAt: Date | string;
  initiatingAt: Date | string | null;
  activatedAt: Date | string | null;
  releasedAt: Date | string | null;
  releaseReason: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): Reservation {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    userId: r.userId,
    callerIdId: r.callerIdId,
    providerConnectionId: r.providerConnectionId,
    providerId: r.providerId,
    contactId: r.contactId,
    destinationE164: r.destinationE164,
    destinationCountry: r.destinationCountry,
    state: r.state,
    estimatedRatePerMinuteUsd: toNum(r.estimatedRatePerMinuteUsd),
    maxDurationSeconds: r.maxDurationSeconds,
    heldAmountUsd: toNum(r.heldAmountUsd),
    actualCostUsd: toNumOrNull(r.actualCostUsd),
    providerCallId: r.providerCallId,
    callId: r.callId,
    expiresAt: toIso(r.expiresAt),
    initiatingAt: toIsoOrNull(r.initiatingAt),
    activatedAt: toIsoOrNull(r.activatedAt),
    releasedAt: toIsoOrNull(r.releasedAt),
    releaseReason: r.releaseReason,
    createdAt: toIso(r.createdAt),
    updatedAt: toIso(r.updatedAt),
  };
}

export function mapCallRow(c: {
  id: string;
  workspaceId: string;
  reservationId: string | null;
  direction: 'outbound' | 'inbound';
  userId: string;
  userName: string;
  userNameSnapshot: string | null;
  contactId: string | null;
  contactName: string;
  contactNameSnapshot: string | null;
  companyName: string;
  companyNameSnapshot: string | null;
  categoryId: string | null;
  categoryNameSnapshot: string | null;
  callerIdId: string;
  callerIdE164: string;
  providerId: ProviderId;
  providerConnectionId: string;
  providerCallId: string | null;
  destinationE164: string;
  destinationCountry: string;
  status: string;
  statusHistoryJson: unknown;
  startedAt: Date | string;
  answeredAt: Date | string | null;
  endedAt: Date | string | null;
  durationSeconds: number;
  outcome: string | null;
  privateNotes: string;
  estimatedRatePerMinuteUsd: unknown;
  heldAmountUsd: unknown;
  actualCostUsd: unknown;
  billedReconciled: boolean;
  recordingJson: unknown;
  consentJson: unknown;
  callbackRoutingReason: string | null;
  deletedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): CallRecord {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    reservationId: c.reservationId,
    direction: c.direction,
    userId: c.userId,
    userName: c.userName || c.userNameSnapshot || '',
    userNameSnapshot: c.userNameSnapshot || c.userName || undefined,
    contactId: c.contactId,
    contactName: c.contactName || c.contactNameSnapshot || '',
    contactNameSnapshot: c.contactNameSnapshot || c.contactName || undefined,
    companyName: c.companyName || c.companyNameSnapshot || '',
    companyNameSnapshot: c.companyNameSnapshot || c.companyName || undefined,
    categoryId: c.categoryId,
    categoryNameSnapshot: c.categoryNameSnapshot,
    callerIdId: c.callerIdId,
    callerIdE164: c.callerIdE164,
    providerId: c.providerId,
    providerConnectionId: c.providerConnectionId,
    providerCallId: c.providerCallId,
    destinationE164: c.destinationE164,
    destinationCountry: c.destinationCountry,
    status: c.status as CallStatus,
    statusHistory: Array.isArray(c.statusHistoryJson)
      ? (c.statusHistoryJson as unknown as CallStatusHistoryEntry[])
      : [],
    startedAt: toIso(c.startedAt),
    answeredAt: toIsoOrNull(c.answeredAt),
    endedAt: toIsoOrNull(c.endedAt),
    durationSeconds: c.durationSeconds,
    outcome: (c.outcome as CallOutcome | null) ?? null,
    privateNotes: c.privateNotes,
    estimatedRatePerMinuteUsd: toNum(c.estimatedRatePerMinuteUsd),
    heldAmountUsd: toNum(c.heldAmountUsd),
    actualCostUsd: toNumOrNull(c.actualCostUsd),
    billedReconciled: c.billedReconciled,
    recording: (c.recordingJson as unknown as CallRecording | null) ?? null,
    consent: (c.consentJson as unknown as ConsentRecord | null) ?? null,
    callbackRoutingReason: c.callbackRoutingReason,
    deletedAt: toIsoOrNull(c.deletedAt),
    createdAt: toIso(c.createdAt),
    updatedAt: toIso(c.updatedAt),
  };
}

export function mapVoicemailRow(v: {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  callerIdId: string;
  callerIdE164: string;
  fromE164: string;
  contactId: string | null;
  contactName: string | null;
  routedUserId: string | null;
  routingReason: string;
  durationSeconds: number;
  transcript: string;
  listened: boolean;
  createdAt: Date | string;
}): VoicemailRecord {
  return {
    id: v.id,
    workspaceId: v.workspaceId,
    providerId: v.providerId,
    callerIdId: v.callerIdId,
    callerIdE164: v.callerIdE164,
    fromE164: v.fromE164,
    contactId: v.contactId,
    contactName: v.contactName || '',
    routedUserId: v.routedUserId,
    routingReason: v.routingReason,
    durationSeconds: v.durationSeconds,
    transcript: v.transcript,
    listened: v.listened,
    createdAt: toIso(v.createdAt),
  };
}

export function mapWebhookEventRow(w: {
  id: string;
  workspaceId: string;
  providerId: ProviderId;
  providerEventId: string;
  eventType: string;
  direction: string | null;
  contentType: string | null;
  signatureValid: boolean;
  deduplicated: boolean;
  applied: boolean;
  rejectedReason: string | null;
  callId: string | null;
  reservationId: string | null;
  receivedAt: Date | string;
}): WebhookEventLog {
  return {
    id: w.id,
    workspaceId: w.workspaceId,
    providerId: w.providerId,
    providerEventId: w.providerEventId,
    eventType: w.eventType,
    direction: w.direction ?? null,
    contentType: w.contentType ?? null,
    signatureValid: w.signatureValid,
    deduplicated: w.deduplicated,
    applied: w.applied,
    rejectedReason: w.rejectedReason,
    callId: w.callId,
    reservationId: w.reservationId,
    receivedAt: toIso(w.receivedAt),
  };
}

export function mapFollowUpRow(f: {
  id: string;
  workspaceId: string;
  userId: string;
  contactId: string | null;
  contactName: string | null;
  companyName: string | null;
  phoneE164: string | null;
  callId: string | null;
  categoryId: string | null;
  categoryNameSnapshot: string | null;
  ownerNameSnapshot: string | null;
  title: string;
  outcomeTrigger: string | null;
  dueAt: Date | string;
  timezone: string;
  status: string;
  notes: string;
  completedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): FollowUp {
  return {
    id: f.id,
    workspaceId: f.workspaceId,
    userId: f.userId,
    contactId: f.contactId,
    contactName: f.contactName || '',
    companyName: f.companyName || '',
    phoneE164: f.phoneE164 || '',
    callId: f.callId,
    categoryId: f.categoryId,
    categoryNameSnapshot: f.categoryNameSnapshot,
    ownerNameSnapshot: f.ownerNameSnapshot || undefined,
    title: f.title,
    outcomeTrigger: (f.outcomeTrigger as CallOutcome | null) ?? null,
    dueAt: toIso(f.dueAt),
    timezone: f.timezone,
    status: f.status as FollowUp['status'],
    notes: f.notes,
    completedAt: toIsoOrNull(f.completedAt),
    createdAt: toIso(f.createdAt),
    updatedAt: toIso(f.updatedAt),
  };
}

export function mapReminderRow(r: {
  id: string;
  workspaceId: string;
  ownerUserId: string;
  title: string;
  notes: string;
  type: ReminderType;
  dueAt: Date | string;
  timezone: string;
  status: string;
  contactId: string | null;
  contactNameSnapshot: string | null;
  completedAt: Date | string | null;
  notifiedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): Reminder {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    ownerUserId: r.ownerUserId,
    title: r.title,
    notes: r.notes,
    type: r.type,
    dueAt: toIso(r.dueAt),
    timezone: r.timezone,
    status: r.status === 'completed' ? 'completed' : 'pending',
    contactId: r.contactId,
    contactNameSnapshot: r.contactNameSnapshot,
    completedAt: toIsoOrNull(r.completedAt),
    notifiedAt: toIsoOrNull(r.notifiedAt),
    createdAt: toIso(r.createdAt),
    updatedAt: toIso(r.updatedAt),
  };
}

export function mapCallScriptRow(s: {
  id: string;
  workspaceId: string;
  ownerUserId: string | null;
  title: string;
  categoryId: string | null;
  opening: string;
  sections: unknown;
  objections: unknown;
  closing: string;
  archived: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}): CallScript {
  return {
    id: s.id,
    workspaceId: s.workspaceId,
    ownerUserId: s.ownerUserId || '',
    title: s.title,
    categoryId: s.categoryId,
    opening: s.opening,
    sections: Array.isArray(s.sections) ? (s.sections as unknown as CallScriptSection[]) : [],
    objections: Array.isArray(s.objections)
      ? (s.objections as unknown as { trigger: string; response: string }[])
      : [],
    closing: s.closing,
    archived: s.archived,
    createdAt: toIso(s.createdAt),
    updatedAt: toIso(s.updatedAt),
  };
}

export function mapTargetRow(t: {
  id: string;
  workspaceId: string;
  scope: string;
  userId: string | null;
  period: string;
  callTarget: number;
  meetingTarget: number;
  updatedAt: Date | string;
}): TargetRecord {
  return {
    id: t.id,
    workspaceId: t.workspaceId,
    scope: t.scope === 'user' ? 'user' : 'team',
    userId: t.userId,
    period: t.period === 'weekly' || t.period === 'monthly' ? t.period : 'daily',
    callTarget: t.callTarget,
    meetingTarget: t.meetingTarget,
    updatedAt: toIso(t.updatedAt),
  };
}

export function mapNotificationRow(n: {
  id: string;
  workspaceId: string;
  userId: string;
  event: string;
  title: string;
  message: string;
  severity: string;
  resourceType: string | null;
  resourceId: string | null;
  dedupeKey: string | null;
  read: boolean;
  createdAt: Date | string;
}): NotificationRecord {
  return {
    id: n.id,
    workspaceId: n.workspaceId,
    userId: n.userId,
    event: n.event,
    title: n.title,
    message: n.message,
    severity: (n.severity as NotificationRecord['severity']) || 'info',
    resourceType: n.resourceType || undefined,
    resourceId: n.resourceId || undefined,
    dedupeKey: n.dedupeKey || undefined,
    read: n.read,
    createdAt: toIso(n.createdAt),
  };
}

export function mapAuditLogRow(a: {
  id: string;
  workspaceId: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadataJson: unknown;
  requestContext: string;
  createdAt: Date | string;
}): AuditLog {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    actorUserId: a.actorUserId,
    actorName: a.actorName,
    actorRole: a.actorRole,
    action: a.action,
    resourceType: a.resourceType,
    resourceId: a.resourceId,
    metadata: (a.metadataJson as unknown as AuditLog['metadata']) || {},
    requestContext: a.requestContext,
    createdAt: toIso(a.createdAt),
  };
}

export function mapJobRunRow(j: {
  id: string;
  jobName: string;
  status: string;
  processedCount: number;
  detail: string;
  ranAt: Date | string;
}): JobRunLog {
  return {
    id: j.id,
    jobName: j.jobName,
    status: j.status === 'error' ? 'error' : 'ok',
    processedCount: j.processedCount,
    detail: j.detail,
    ranAt: toIso(j.ranAt),
  };
}
