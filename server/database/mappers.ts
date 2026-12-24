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
  RecordingPolicy,
  RefreshTokenRecord,
  Reminder,
  Reservation,
  RinglyDatabase,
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

const toIso = (d: Date | string | null | undefined): string =>
  d instanceof Date ? d.toISOString() : d ? new Date(d).toISOString() : new Date().toISOString();

const toIsoOrNull = (d: Date | string | null | undefined): string | null =>
  d ? (d instanceof Date ? d.toISOString() : new Date(d).toISOString()) : null;

const toDate = (s: string | Date): Date => (s instanceof Date ? s : new Date(s));

const toDateOrNull = (s: string | Date | null | undefined): Date | null =>
  s ? (s instanceof Date ? s : new Date(s)) : null;

const toNum = (v: unknown, fallback = 0): number => {
  if (v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const toNumOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const asJson = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

const asNullableJson = (v: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  v === null || v === undefined ? Prisma.JsonNull : (v as Prisma.InputJsonValue);

export async function loadDatabaseFromTx(tx: PrismaTx): Promise<RinglyDatabase> {
  const [
    workspaces,
    users,
    invitations,
    passwordResetTokens,
    refreshTokens,
    categories,
    contacts,
    providerConnections,
    callerIds,
    suppressionEntries,
    recordingPolicies,
    reservations,
    calls,
    voicemails,
    webhookEvents,
    followUps,
    reminders,
    scripts,
    targets,
    notifications,
    auditLogs,
    jobRuns,
  ] = await Promise.all([
    tx.workspace.findMany(),
    tx.user.findMany(),
    tx.invitation.findMany(),
    tx.passwordResetToken.findMany(),
    tx.refreshToken.findMany(),
    tx.category.findMany(),
    tx.contact.findMany(),
    tx.providerConnection.findMany(),
    tx.callerIdNumber.findMany(),
    tx.suppressionEntry.findMany(),
    tx.recordingPolicy.findMany(),
    tx.reservation.findMany(),
    tx.call.findMany(),
    tx.voicemail.findMany(),
    tx.webhookEvent.findMany(),
    tx.followUp.findMany(),
    tx.reminder.findMany(),
    tx.callScript.findMany(),
    tx.target.findMany(),
    tx.notification.findMany(),
    tx.auditLog.findMany(),
    tx.jobRun.findMany(),
  ]);

  return {
    workspaces: workspaces.map((w): Workspace => ({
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
    })),
    users: users.map(mapUserRow),
    invitations: invitations.map((i): Invitation => ({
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
    })),
    passwordResetTokens: passwordResetTokens.map((t): PasswordResetToken => ({
      id: t.id,
      workspaceId: t.workspaceId,
      userId: t.userId,
      tokenHash: t.tokenHash,
      mode: t.mode === 'resend' ? 'resend' : 'manual_link',
      createdByUserId: t.createdByUserId,
      expiresAt: toIso(t.expiresAt),
      usedAt: toIsoOrNull(t.usedAt),
      createdAt: toIso(t.createdAt),
    })),
    refreshTokens: refreshTokens.map((t): RefreshTokenRecord => ({
      id: t.id,
      userId: t.userId,
      workspaceId: t.workspaceId,
      tokenHash: t.tokenHash,
      sessionVersion: t.sessionVersion,
      expiresAt: toIso(t.expiresAt),
      revokedAt: toIsoOrNull(t.revokedAt),
      createdAt: toIso(t.createdAt),
    })),
    categories: categories.map((c): Category => ({
      id: c.id,
      workspaceId: c.workspaceId,
      name: c.name,
      description: c.description,
      archived: c.archived,
      createdAt: toIso(c.createdAt),
      updatedAt: toIso(c.updatedAt),
    })),
    contacts: contacts.map((c): Contact => ({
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
    })),
    providerConnections: providerConnections.map((p): ProviderConnection => ({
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
      voiceCapabilitiesJson: (p.voiceCapabilitiesJson as Record<string, boolean | string | string[]> | null) ?? null,
      providerSpendCapUsd: toNumOrNull(p.providerSpendCapUsd),
      geoPermissionsConfigured: p.geoPermissionsConfigured || [],
      lastVerifiedAt: toIsoOrNull(p.lastVerifiedAt),
      lastError: p.lastError,
      createdAt: toIso(p.createdAt),
      updatedAt: toIso(p.updatedAt),
    })),
    callerIds: callerIds.map((c): CallerIdNumber => ({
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
      voiceCapabilitiesJson: (c.voiceCapabilitiesJson as Record<string, boolean | string | string[]> | null) ?? null,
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
    })),
    suppressionEntries: suppressionEntries.map((s): SuppressionEntry => ({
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
    })),
    recordingPolicies: recordingPolicies.map((p): RecordingPolicy => ({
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
    })),
    reservations: reservations.map((r): Reservation => ({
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
    })),
    calls: calls.map((c): CallRecord => ({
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
    })),
    voicemails: voicemails.map((v): VoicemailRecord => ({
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
    })),
    webhookEvents: webhookEvents.map((w): WebhookEventLog => ({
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
    })),
    followUps: followUps.map((f): FollowUp => ({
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
    })),
    reminders: reminders.map((r): Reminder => ({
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
    })),
    scripts: scripts.map((s): CallScript => ({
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
    })),
    targets: targets.map((t): TargetRecord => ({
      id: t.id,
      workspaceId: t.workspaceId,
      scope: t.scope === 'user' ? 'user' : 'team',
      userId: t.userId,
      period: (t.period === 'weekly' || t.period === 'monthly' ? t.period : 'daily'),
      callTarget: t.callTarget,
      meetingTarget: t.meetingTarget,
      updatedAt: toIso(t.updatedAt),
    })),
    notifications: notifications.map((n): NotificationRecord => ({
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
    })),
    auditLogs: auditLogs.map((a): AuditLog => ({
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
    })),
    jobRuns: jobRuns.map((j): JobRunLog => ({
      id: j.id,
      jobName: j.jobName,
      status: j.status === 'error' ? 'error' : 'ok',
      processedCount: j.processedCount,
      detail: j.detail,
      ranAt: toIso(j.ranAt),
    })),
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
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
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
    themePreference: (u.themePreference === 'light' || u.themePreference === 'dark' ? u.themePreference : 'system') as ThemePreference,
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

function diffCollection<T extends { id: string }>(
  beforeList: T[],
  afterList: T[]
): { created: T[]; updated: T[]; deletedIds: string[] } {
  const beforeMap = new Map<string, { item: T; sig: string }>();
  for (const item of beforeList) {
    beforeMap.set(item.id, { item, sig: JSON.stringify(item) });
  }
  const afterIds = new Set<string>();
  const created: T[] = [];
  const updated: T[] = [];

  for (const item of afterList) {
    afterIds.add(item.id);
    const prev = beforeMap.get(item.id);
    if (!prev) {
      created.push(item);
    } else if (prev.sig !== JSON.stringify(item)) {
      updated.push(item);
    }
  }

  const deletedIds: string[] = [];
  for (const id of beforeMap.keys()) {
    if (!afterIds.has(id)) {
      deletedIds.push(id);
    }
  }

  return { created, updated, deletedIds };
}

/**
 * Persists every row-level insert, update, and delete strictly inside the active Prisma PostgreSQL transaction.
 * Respects FK ordering for inserts (parents before children) and deletes (children before parents).
 */
export async function persistDatabaseDiffToTx(
  tx: PrismaTx,
  before: RinglyDatabase,
  after: RinglyDatabase
): Promise<void> {
  // --- INSERTS & UPDATES (Parent -> Child order) ---
  const wsDiff = diffCollection(before.workspaces, after.workspaces);
  for (const w of wsDiff.created) {
    await tx.workspace.create({
      data: {
        id: w.id,
        name: w.name,
        type: w.type,
        ownerUserId: w.ownerUserId || null,
        outboundSuspended: w.outboundSuspended,
        outboundSuspendedReason: w.outboundSuspendedReason,
        settingsJson: asJson(w.settings),
        companyProfileJson: asNullableJson(w.companyProfile),
        createdAt: toDate(w.createdAt),
        updatedAt: toDate(w.updatedAt),
      },
    });
  }
  for (const w of wsDiff.updated) {
    await tx.workspace.update({
      where: { id: w.id },
      data: {
        name: w.name,
        type: w.type,
        ownerUserId: w.ownerUserId || null,
        outboundSuspended: w.outboundSuspended,
        outboundSuspendedReason: w.outboundSuspendedReason,
        settingsJson: asJson(w.settings),
        companyProfileJson: asNullableJson(w.companyProfile),
        updatedAt: toDate(w.updatedAt),
      },
    });
  }

  const userDiff = diffCollection(before.users, after.users);
  for (const u of userDiff.created) {
    await tx.user.create({
      data: {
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
        themePreference: u.themePreference,
        timezone: u.timezone,
        defaultCallerIdId: u.defaultCallerIdId,
        dailyTarget: u.dailyTarget,
        dailyMeetingTarget: u.dailyMeetingTarget ?? 3,
        mfaEnabled: u.mfaEnabled,
        mfaSecretEncrypted: u.mfaSecretEncrypted,
        recoveryCodeHashes: u.recoveryCodeHashes,
        notificationsEnabled: u.notificationsEnabled,
        createdAt: toDate(u.createdAt),
        updatedAt: toDate(u.updatedAt),
        deletedAt: toDateOrNull(u.deletedAt),
      },
    });
  }
  for (const u of userDiff.updated) {
    await tx.user.update({
      where: { id: u.id },
      data: {
        email: u.email,
        name: u.name,
        jobTitle: u.jobTitle,
        role: u.role,
        status: u.status,
        emailVerified: u.emailVerified,
        passwordHash: u.passwordHash,
        sessionVersion: u.sessionVersion,
        themePreference: u.themePreference,
        timezone: u.timezone,
        defaultCallerIdId: u.defaultCallerIdId,
        dailyTarget: u.dailyTarget,
        dailyMeetingTarget: u.dailyMeetingTarget ?? 3,
        mfaEnabled: u.mfaEnabled,
        mfaSecretEncrypted: u.mfaSecretEncrypted,
        recoveryCodeHashes: u.recoveryCodeHashes,
        notificationsEnabled: u.notificationsEnabled,
        updatedAt: toDate(u.updatedAt),
        deletedAt: toDateOrNull(u.deletedAt),
      },
    });
  }

  const catDiff = diffCollection(before.categories, after.categories);
  for (const c of catDiff.created) {
    await tx.category.create({
      data: {
        id: c.id,
        workspaceId: c.workspaceId,
        name: c.name,
        description: c.description,
        archived: c.archived,
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      },
    });
  }
  for (const c of catDiff.updated) {
    await tx.category.update({
      where: { id: c.id },
      data: { name: c.name, description: c.description, archived: c.archived, updatedAt: toDate(c.updatedAt) },
    });
  }

  const invDiff = diffCollection(before.invitations, after.invitations);
  for (const i of invDiff.created) {
    await tx.invitation.create({
      data: {
        id: i.id,
        workspaceId: i.workspaceId,
        email: i.email,
        name: i.name,
        role: i.role,
        tokenHash: i.tokenHash,
        deliveryMode: i.deliveryMode,
        deliveryStatus: i.deliveryStatus,
        lastError: i.lastError,
        invitedById: i.invitedByUserId,
        expiresAt: toDate(i.expiresAt),
        usedAt: toDateOrNull(i.usedAt),
        createdAt: toDate(i.createdAt),
      },
    });
  }
  for (const i of invDiff.updated) {
    await tx.invitation.update({
      where: { id: i.id },
      data: {
        deliveryMode: i.deliveryMode,
        deliveryStatus: i.deliveryStatus,
        lastError: i.lastError,
        usedAt: toDateOrNull(i.usedAt),
      },
    });
  }

  const prtDiff = diffCollection(before.passwordResetTokens, after.passwordResetTokens);
  for (const t of prtDiff.created) {
    await tx.passwordResetToken.create({
      data: {
        id: t.id,
        userId: t.userId,
        workspaceId: t.workspaceId,
        tokenHash: t.tokenHash,
        mode: t.mode,
        createdByUserId: t.createdByUserId,
        expiresAt: toDate(t.expiresAt),
        usedAt: toDateOrNull(t.usedAt),
        createdAt: toDate(t.createdAt),
      },
    });
  }
  for (const t of prtDiff.updated) {
    await tx.passwordResetToken.update({
      where: { id: t.id },
      data: { usedAt: toDateOrNull(t.usedAt) },
    });
  }

  const rtDiff = diffCollection(before.refreshTokens, after.refreshTokens);
  for (const t of rtDiff.created) {
    await tx.refreshToken.create({
      data: {
        id: t.id,
        userId: t.userId,
        workspaceId: t.workspaceId,
        tokenHash: t.tokenHash,
        sessionVersion: t.sessionVersion,
        expiresAt: toDate(t.expiresAt),
        revokedAt: toDateOrNull(t.revokedAt),
        createdAt: toDate(t.createdAt),
      },
    });
  }
  for (const t of rtDiff.updated) {
    await tx.refreshToken.update({
      where: { id: t.id },
      data: { revokedAt: toDateOrNull(t.revokedAt) },
    });
  }

  const contactDiff = diffCollection(before.contacts, after.contacts);
  for (const c of contactDiff.created) {
    await tx.contact.create({
      data: {
        id: c.id,
        workspaceId: c.workspaceId,
        company: c.company,
        name: c.name,
        jobTitle: c.jobTitle,
        phoneRaw: c.phoneRaw,
        phoneE164: c.phoneE164,
        mobileRaw: c.mobileRaw,
        mobileE164: c.mobileE164,
        additionalNumbers: c.additionalNumbers,
        email: c.email,
        city: c.city,
        state: c.state,
        country: c.country,
        timezone: c.timezone,
        website: c.website,
        linkedinUrl: c.linkedinUrl,
        categoryId: c.categoryId,
        categoryNameSnapshot: c.categoryNameSnapshot ?? null,
        stage: c.stage,
        assignedUserId: c.assignedUserId,
        sharedNotesJson: asJson(c.sharedNotes),
        lastContactedAt: toDateOrNull(c.lastContactedAt),
        archived: c.archived,
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      },
    });
  }
  for (const c of contactDiff.updated) {
    await tx.contact.update({
      where: { id: c.id },
      data: {
        company: c.company,
        name: c.name,
        jobTitle: c.jobTitle,
        phoneRaw: c.phoneRaw,
        phoneE164: c.phoneE164,
        mobileRaw: c.mobileRaw,
        mobileE164: c.mobileE164,
        additionalNumbers: c.additionalNumbers,
        email: c.email,
        city: c.city,
        state: c.state,
        country: c.country,
        timezone: c.timezone,
        website: c.website,
        linkedinUrl: c.linkedinUrl,
        categoryId: c.categoryId,
        categoryNameSnapshot: c.categoryNameSnapshot ?? null,
        stage: c.stage,
        assignedUserId: c.assignedUserId,
        sharedNotesJson: asJson(c.sharedNotes),
        lastContactedAt: toDateOrNull(c.lastContactedAt),
        archived: c.archived,
        updatedAt: toDate(c.updatedAt),
      },
    });
  }

  const provDiff = diffCollection(before.providerConnections, after.providerConnections);
  for (const p of provDiff.created) {
    await tx.providerConnection.create({
      data: {
        id: p.id,
        workspaceId: p.workspaceId,
        providerId: p.providerId,
        displayName: p.displayName,
        mode: p.mode,
        enabled: p.enabled,
        status: p.status,
        encryptedCredentials: p.encryptedCredentials,
        credentialFieldsConfigured: p.credentialFieldsConfigured,
        webhookUrlPath: p.webhookUrlPath,
        answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
        voiceCapabilitiesJson: asNullableJson(p.voiceCapabilitiesJson),
        providerSpendCapUsd: p.providerSpendCapUsd,
        geoPermissionsConfigured: p.geoPermissionsConfigured,
        lastVerifiedAt: toDateOrNull(p.lastVerifiedAt),
        lastError: p.lastError,
        createdAt: toDate(p.createdAt),
        updatedAt: toDate(p.updatedAt),
      },
    });
  }
  for (const p of provDiff.updated) {
    await tx.providerConnection.update({
      where: { id: p.id },
      data: {
        displayName: p.displayName,
        mode: 'live',
        enabled: p.enabled,
        status: p.status,
        encryptedCredentials: p.encryptedCredentials,
        credentialFieldsConfigured: p.credentialFieldsConfigured,
        answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
        voiceCapabilitiesJson: asNullableJson(p.voiceCapabilitiesJson),
        providerSpendCapUsd: p.providerSpendCapUsd,
        geoPermissionsConfigured: p.geoPermissionsConfigured,
        lastVerifiedAt: toDateOrNull(p.lastVerifiedAt),
        lastError: p.lastError,
        updatedAt: toDate(p.updatedAt),
      },
    });
  }

  const cidDiff = diffCollection(before.callerIds, after.callerIds);
  for (const c of cidDiff.created) {
    await tx.callerIdNumber.create({
      data: {
        id: c.id,
        workspaceId: c.workspaceId,
        providerConnectionId: c.providerConnectionId,
        providerId: c.providerId,
        phoneE164: c.phoneE164,
        label: c.label,
        country: c.country,
        numberType: c.numberType,
        providerNumberSid: c.providerNumberSid ?? null,
        webhookConfigured: c.webhookConfigured ?? false,
        voiceCapabilitiesJson: asNullableJson(c.voiceCapabilitiesJson),
        inboundCapable: c.inboundCapable,
        outboundCapable: c.outboundCapable,
        approvedForOutbound: c.approvedForOutbound,
        approvedByUserId: c.approvedByUserId,
        approvedAt: toDateOrNull(c.approvedAt),
        status: c.status,
        isSharedPool: c.isSharedPool,
        assignedUserIds: c.assignedUserIds,
        permittedCountries: c.permittedCountries,
        providerPermittedCountries: c.providerPermittedCountries,
        rateVerified: c.rateVerified,
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      },
    });
  }
  for (const c of cidDiff.updated) {
    await tx.callerIdNumber.update({
      where: { id: c.id },
      data: {
        label: c.label,
        providerNumberSid: c.providerNumberSid ?? null,
        webhookConfigured: c.webhookConfigured ?? false,
        voiceCapabilitiesJson: asNullableJson(c.voiceCapabilitiesJson),
        approvedForOutbound: c.approvedForOutbound,
        approvedByUserId: c.approvedByUserId,
        approvedAt: toDateOrNull(c.approvedAt),
        status: c.status,
        isSharedPool: c.isSharedPool,
        assignedUserIds: c.assignedUserIds,
        permittedCountries: c.permittedCountries,
        providerPermittedCountries: c.providerPermittedCountries,
        rateVerified: c.rateVerified,
        updatedAt: toDate(c.updatedAt),
      },
    });
  }

  const supDiff = diffCollection(before.suppressionEntries, after.suppressionEntries);
  for (const s of supDiff.created) {
    await tx.suppressionEntry.create({
      data: {
        id: s.id,
        workspaceId: s.workspaceId,
        phoneE164: s.phoneE164,
        reason: s.reason,
        note: s.note,
        addedByUserId: s.addedByUserId,
        addedByName: s.addedByName,
        externalLegalBlock: s.externalLegalBlock,
        active: s.active,
        removedByUserId: s.removedByUserId,
        removedReason: s.removedReason,
        removedAt: toDateOrNull(s.removedAt),
        createdAt: toDate(s.createdAt),
      },
    });
  }
  for (const s of supDiff.updated) {
    await tx.suppressionEntry.update({
      where: { id: s.id },
      data: {
        note: s.note,
        active: s.active,
        removedByUserId: s.removedByUserId,
        removedReason: s.removedReason,
        removedAt: toDateOrNull(s.removedAt),
      },
    });
  }

  const polDiff = diffCollection(before.recordingPolicies, after.recordingPolicies);
  for (const p of polDiff.created) {
    await tx.recordingPolicy.create({
      data: {
        id: p.id,
        workspaceId: p.workspaceId,
        jurisdiction: p.jurisdiction,
        label: p.label,
        version: p.version,
        consentMethod: p.consentMethod,
        announcementText: p.announcementText,
        enabled: p.enabled,
        legalApprovalNote: p.legalApprovalNote,
        updatedAt: toDate(p.updatedAt),
      },
    });
  }
  for (const p of polDiff.updated) {
    await tx.recordingPolicy.update({
      where: { id: p.id },
      data: {
        label: p.label,
        version: p.version,
        consentMethod: p.consentMethod,
        announcementText: p.announcementText,
        enabled: p.enabled,
        legalApprovalNote: p.legalApprovalNote,
        updatedAt: toDate(p.updatedAt),
      },
    });
  }

  const resDiff = diffCollection(before.reservations, after.reservations);
  for (const r of resDiff.created) {
    await tx.reservation.create({
      data: {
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
        estimatedRatePerMinuteUsd: r.estimatedRatePerMinuteUsd,
        maxDurationSeconds: r.maxDurationSeconds,
        heldAmountUsd: r.heldAmountUsd,
        actualCostUsd: r.actualCostUsd,
        providerCallId: r.providerCallId,
        callId: r.callId,
        expiresAt: toDate(r.expiresAt),
        initiatingAt: toDateOrNull(r.initiatingAt),
        activatedAt: toDateOrNull(r.activatedAt),
        releasedAt: toDateOrNull(r.releasedAt),
        releaseReason: r.releaseReason,
        createdAt: toDate(r.createdAt),
        updatedAt: toDate(r.updatedAt),
      },
    });
  }
  for (const r of resDiff.updated) {
    await tx.reservation.update({
      where: { id: r.id },
      data: {
        state: r.state,
        actualCostUsd: r.actualCostUsd,
        providerCallId: r.providerCallId,
        callId: r.callId,
        expiresAt: toDate(r.expiresAt),
        initiatingAt: toDateOrNull(r.initiatingAt),
        activatedAt: toDateOrNull(r.activatedAt),
        releasedAt: toDateOrNull(r.releasedAt),
        releaseReason: r.releaseReason,
        updatedAt: toDate(r.updatedAt),
      },
    });
  }

  const callDiff = diffCollection(before.calls, after.calls);
  for (const c of callDiff.created) {
    await tx.call.create({
      data: {
        id: c.id,
        workspaceId: c.workspaceId,
        reservationId: c.reservationId,
        direction: c.direction,
        userId: c.userId,
        userName: c.userName,
        userNameSnapshot: c.userNameSnapshot ?? (c.userName || null),
        contactId: c.contactId,
        contactName: c.contactName,
        contactNameSnapshot: c.contactNameSnapshot ?? (c.contactName || null),
        companyName: c.companyName,
        companyNameSnapshot: c.companyNameSnapshot ?? (c.companyName || null),
        categoryId: c.categoryId,
        categoryNameSnapshot: c.categoryNameSnapshot ?? null,
        callerIdId: c.callerIdId,
        callerIdE164: c.callerIdE164,
        providerId: c.providerId,
        providerConnectionId: c.providerConnectionId,
        providerCallId: c.providerCallId,
        destinationE164: c.destinationE164,
        destinationCountry: c.destinationCountry,
        status: c.status,
        statusHistoryJson: asJson(c.statusHistory),
        startedAt: toDate(c.startedAt),
        answeredAt: toDateOrNull(c.answeredAt),
        endedAt: toDateOrNull(c.endedAt),
        durationSeconds: c.durationSeconds,
        outcome: c.outcome,
        privateNotes: c.privateNotes,
        estimatedRatePerMinuteUsd: c.estimatedRatePerMinuteUsd,
        heldAmountUsd: c.heldAmountUsd,
        actualCostUsd: c.actualCostUsd,
        billedReconciled: c.billedReconciled,
        consentJson: asNullableJson(c.consent),
        recordingJson: asNullableJson(c.recording),
        callbackRoutingReason: c.callbackRoutingReason ?? null,
        deletedAt: toDateOrNull(c.deletedAt),
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      },
    });
  }
  for (const c of callDiff.updated) {
    await tx.call.update({
      where: { id: c.id },
      data: {
        status: c.status,
        statusHistoryJson: asJson(c.statusHistory),
        answeredAt: toDateOrNull(c.answeredAt),
        endedAt: toDateOrNull(c.endedAt),
        durationSeconds: c.durationSeconds,
        outcome: c.outcome,
        privateNotes: c.privateNotes,
        actualCostUsd: c.actualCostUsd,
        billedReconciled: c.billedReconciled,
        consentJson: asNullableJson(c.consent),
        recordingJson: asNullableJson(c.recording),
        callbackRoutingReason: c.callbackRoutingReason ?? null,
        deletedAt: toDateOrNull(c.deletedAt),
        updatedAt: toDate(c.updatedAt),
      },
    });
  }

  const vmDiff = diffCollection(before.voicemails, after.voicemails);
  for (const v of vmDiff.created) {
    await tx.voicemail.create({
      data: {
        id: v.id,
        workspaceId: v.workspaceId,
        providerId: v.providerId,
        callerIdId: v.callerIdId,
        callerIdE164: v.callerIdE164,
        fromE164: v.fromE164,
        contactId: v.contactId,
        contactName: v.contactName,
        routedUserId: v.routedUserId,
        routingReason: v.routingReason,
        durationSeconds: v.durationSeconds,
        transcript: v.transcript,
        listened: v.listened,
        createdAt: toDate(v.createdAt),
      },
    });
  }
  for (const v of vmDiff.updated) {
    await tx.voicemail.update({ where: { id: v.id }, data: { listened: v.listened } });
  }

  const whDiff = diffCollection(before.webhookEvents, after.webhookEvents);
  for (const w of whDiff.created) {
    await tx.webhookEvent.create({
      data: {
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
        receivedAt: toDate(w.receivedAt),
      },
    });
  }
  for (const w of whDiff.updated) {
    await tx.webhookEvent.update({
      where: { id: w.id },
      data: {
        deduplicated: w.deduplicated,
        applied: w.applied,
        rejectedReason: w.rejectedReason,
        callId: w.callId,
        reservationId: w.reservationId,
      },
    });
  }

  const fuDiff = diffCollection(before.followUps, after.followUps);
  for (const f of fuDiff.created) {
    await tx.followUp.create({
      data: {
        id: f.id,
        workspaceId: f.workspaceId,
        userId: f.userId,
        ownerNameSnapshot: f.ownerNameSnapshot ?? null,
        contactId: f.contactId,
        contactName: f.contactName,
        companyName: f.companyName,
        phoneE164: f.phoneE164,
        callId: f.callId,
        categoryId: f.categoryId ?? null,
        categoryNameSnapshot: f.categoryNameSnapshot ?? null,
        title: f.title,
        outcomeTrigger: f.outcomeTrigger,
        dueAt: toDate(f.dueAt),
        timezone: f.timezone,
        status: f.status,
        notes: f.notes,
        completedAt: toDateOrNull(f.completedAt),
        createdAt: toDate(f.createdAt),
        updatedAt: toDate(f.updatedAt),
      },
    });
  }
  for (const f of fuDiff.updated) {
    await tx.followUp.update({
      where: { id: f.id },
      data: {
        userId: f.userId,
        ownerNameSnapshot: f.ownerNameSnapshot ?? null,
        contactId: f.contactId,
        contactName: f.contactName,
        companyName: f.companyName,
        phoneE164: f.phoneE164,
        categoryId: f.categoryId ?? null,
        categoryNameSnapshot: f.categoryNameSnapshot ?? null,
        title: f.title,
        dueAt: toDate(f.dueAt),
        timezone: f.timezone,
        status: f.status,
        notes: f.notes,
        completedAt: toDateOrNull(f.completedAt),
        updatedAt: toDate(f.updatedAt),
      },
    });
  }

  const remDiff = diffCollection(before.reminders, after.reminders);
  for (const r of remDiff.created) {
    await tx.reminder.create({
      data: {
        id: r.id,
        workspaceId: r.workspaceId,
        ownerUserId: r.ownerUserId,
        title: r.title,
        notes: r.notes,
        type: r.type,
        dueAt: toDate(r.dueAt),
        timezone: r.timezone,
        status: r.status,
        contactId: r.contactId,
        contactNameSnapshot: r.contactNameSnapshot,
        completedAt: toDateOrNull(r.completedAt),
        notifiedAt: toDateOrNull(r.notifiedAt),
        createdAt: toDate(r.createdAt),
        updatedAt: toDate(r.updatedAt),
      },
    });
  }
  for (const r of remDiff.updated) {
    await tx.reminder.update({
      where: { id: r.id },
      data: {
        title: r.title,
        notes: r.notes,
        type: r.type,
        dueAt: toDate(r.dueAt),
        timezone: r.timezone,
        status: r.status,
        contactId: r.contactId,
        contactNameSnapshot: r.contactNameSnapshot,
        completedAt: toDateOrNull(r.completedAt),
        notifiedAt: toDateOrNull(r.notifiedAt),
        updatedAt: toDate(r.updatedAt),
      },
    });
  }

  const scrDiff = diffCollection(before.scripts, after.scripts);
  for (const s of scrDiff.created) {
    await tx.callScript.create({
      data: {
        id: s.id,
        workspaceId: s.workspaceId,
        ownerUserId: s.ownerUserId || null,
        title: s.title,
        categoryId: s.categoryId,
        opening: s.opening,
        sections: asJson(s.sections),
        objections: asJson(s.objections),
        closing: s.closing,
        archived: s.archived,
        createdAt: toDate(s.createdAt),
        updatedAt: toDate(s.updatedAt),
      },
    });
  }
  for (const s of scrDiff.updated) {
    await tx.callScript.update({
      where: { id: s.id },
      data: {
        title: s.title,
        categoryId: s.categoryId,
        opening: s.opening,
        sections: asJson(s.sections),
        objections: asJson(s.objections),
        closing: s.closing,
        archived: s.archived,
        updatedAt: toDate(s.updatedAt),
      },
    });
  }

  const tgtDiff = diffCollection(before.targets, after.targets);
  for (const t of tgtDiff.created) {
    await tx.target.create({
      data: {
        id: t.id,
        workspaceId: t.workspaceId,
        scope: t.scope,
        userId: t.userId,
        period: t.period,
        callTarget: t.callTarget,
        meetingTarget: t.meetingTarget,
        updatedAt: toDate(t.updatedAt),
      },
    });
  }
  for (const t of tgtDiff.updated) {
    await tx.target.update({
      where: { id: t.id },
      data: { callTarget: t.callTarget, meetingTarget: t.meetingTarget, updatedAt: toDate(t.updatedAt) },
    });
  }

  const notifDiff = diffCollection(before.notifications, after.notifications);
  for (const n of notifDiff.created) {
    await tx.notification.create({
      data: {
        id: n.id,
        workspaceId: n.workspaceId,
        userId: n.userId,
        event: n.event,
        title: n.title,
        message: n.message,
        severity: n.severity,
        resourceType: n.resourceType ?? null,
        resourceId: n.resourceId ?? null,
        dedupeKey: n.dedupeKey ?? null,
        read: n.read,
        createdAt: toDate(n.createdAt),
      },
    });
  }
  for (const n of notifDiff.updated) {
    await tx.notification.update({ where: { id: n.id }, data: { read: n.read } });
  }

  const auditDiff = diffCollection(before.auditLogs, after.auditLogs);
  for (const a of auditDiff.created) {
    await tx.auditLog.create({
      data: {
        id: a.id,
        workspaceId: a.workspaceId,
        actorUserId: a.actorUserId,
        actorName: a.actorName,
        actorRole: a.actorRole,
        action: a.action,
        resourceType: a.resourceType,
        resourceId: a.resourceId,
        metadataJson: asJson(a.metadata),
        requestContext: a.requestContext,
        createdAt: toDate(a.createdAt),
      },
    });
  }

  const jobDiff = diffCollection(before.jobRuns, after.jobRuns);
  for (const j of jobDiff.created) {
    await tx.jobRun.create({
      data: {
        id: j.id,
        jobName: j.jobName,
        status: j.status,
        processedCount: j.processedCount,
        detail: j.detail,
        ranAt: toDate(j.ranAt),
      },
    });
  }

  // --- DELETES (Child -> Parent order, never cascades historical Call/AuditLog unintentionally) ---
  if (remDiff.deletedIds.length) await tx.reminder.deleteMany({ where: { id: { in: remDiff.deletedIds } } });
  if (fuDiff.deletedIds.length) await tx.followUp.deleteMany({ where: { id: { in: fuDiff.deletedIds } } });
  if (scrDiff.deletedIds.length) await tx.callScript.deleteMany({ where: { id: { in: scrDiff.deletedIds } } });
  if (notifDiff.deletedIds.length) await tx.notification.deleteMany({ where: { id: { in: notifDiff.deletedIds } } });
  if (tgtDiff.deletedIds.length) await tx.target.deleteMany({ where: { id: { in: tgtDiff.deletedIds } } });
  if (rtDiff.deletedIds.length) await tx.refreshToken.deleteMany({ where: { id: { in: rtDiff.deletedIds } } });
  if (prtDiff.deletedIds.length) await tx.passwordResetToken.deleteMany({ where: { id: { in: prtDiff.deletedIds } } });
  if (invDiff.deletedIds.length) await tx.invitation.deleteMany({ where: { id: { in: invDiff.deletedIds } } });
  if (supDiff.deletedIds.length) await tx.suppressionEntry.deleteMany({ where: { id: { in: supDiff.deletedIds } } });
  if (catDiff.deletedIds.length) await tx.category.deleteMany({ where: { id: { in: catDiff.deletedIds } } });
}
