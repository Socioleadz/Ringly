import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type {
  CallOutcome,
  CallRecord,
  Contact,
  FollowUp,
  ProviderId,
  Reservation,
  RinglyDatabase,
  User,
} from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { decryptSecret } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { persistAndEmitNotification } from '../../utils/notifications.ts';
import { checkCallingHours, getRateForCountry, normalizePhoneE164 } from '../../utils/phone.ts';
import { TERMINAL_CALL_STATUSES, UNRELEASED_RESERVATION_STATES } from './call.constants.ts';

function computeSpendUsd(
  db: RinglyDatabase,
  workspaceId: string,
  userId: string | null,
  sinceMs: number
): number {
  let total = 0;
  for (const r of db.reservations) {
    if (r.workspaceId !== workspaceId) continue;
    if (userId && r.userId !== userId) continue;
    if (new Date(r.createdAt).getTime() < sinceMs) continue;
    if (UNRELEASED_RESERVATION_STATES.has(r.state)) total += r.heldAmountUsd;
  }
  for (const c of db.calls) {
    if (c.workspaceId !== workspaceId || c.direction !== 'outbound') continue;
    if (userId && c.userId !== userId) continue;
    if (new Date(c.startedAt).getTime() < sinceMs) continue;
    if (c.reservationId) {
      const res = db.reservations.find((r) => r.id === c.reservationId);
      if (res && UNRELEASED_RESERVATION_STATES.has(res.state)) continue;
    }
    total += c.actualCostUsd ?? c.heldAmountUsd;
  }
  return Number(total.toFixed(6));
}

export interface AuthorizeCallInput {
  workspaceId: string;
  userId: string;
  callerIdId: string;
  destinationRaw: string;
  contactId?: string | null;
  now?: Date;
  reservationTtlSeconds?: number;
}

export interface AuthorizeCallResult {
  reservation: Reservation;
  destinationE164: string;
  destinationCountry: string;
  destinationTimezone: string;
  jurisdiction: string;
  recentlyContactedWarning: boolean;
  recentlyContactedAt: string | null;
  recordingPolicy: {
    enabled: boolean;
    method: string;
    jurisdiction: string;
    version: number;
    announcementText: string;
  };
}

export async function authorizeAndReserveCall(
  store: RinglyStore,
  input: AuthorizeCallInput
): Promise<AuthorizeCallResult> {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();

  return store.withTransaction((db) => {
    const workspace = db.workspaces.find((w) => w.id === input.workspaceId);
    if (!workspace) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    if (workspace.outboundSuspended) {
      throw createAppError(
        403,
        'OUTBOUND_SUSPENDED',
        workspace.outboundSuspendedReason || 'Outbound calling is suspended for this workspace.'
      );
    }

    const user = db.users.find(
      (u) => u.id === input.userId && u.workspaceId === input.workspaceId && u.status === 'ACTIVE' && !u.deletedAt
    );
    if (!user) throw createAppError(403, 'USER_INACTIVE', 'Your account is not active for outbound calling.');

    const callerId = db.callerIds.find((c) => c.id === input.callerIdId && c.workspaceId === input.workspaceId);
    if (!callerId) throw createAppError(404, 'CALLER_ID_NOT_FOUND', 'Caller ID not found in this workspace.');
    if (callerId.status !== 'active' || !callerId.outboundCapable) {
      throw createAppError(403, 'CALLER_ID_UNAVAILABLE', `Caller ID ${callerId.phoneE164} is not active for outbound calls.`);
    }
    if (!callerId.approvedForOutbound) {
      throw createAppError(403, 'CALLER_ID_NOT_APPROVED', `Admin must approve ${callerId.phoneE164} before outbound use.`);
    }
    const userAllowed = user.role === 'ADMIN' || callerId.isSharedPool || callerId.assignedUserIds.includes(user.id);
    if (!userAllowed) {
      throw createAppError(403, 'CALLER_ID_FORBIDDEN', 'You are not assigned to this caller ID.');
    }

    const providerConn = db.providerConnections.find(
      (p) => p.id === callerId.providerConnectionId && p.workspaceId === input.workspaceId
    );
    if (!providerConn || !providerConn.enabled) {
      throw createAppError(403, 'PROVIDER_DISABLED', `Telephony provider ${callerId.providerId} is disabled.`);
    }

    let contact: Contact | undefined;
    if (input.contactId) {
      contact = db.contacts.find((c) => c.id === input.contactId && c.workspaceId === input.workspaceId && !c.archived);
      if (!contact) throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found or archived.');
    }

    const normalized = normalizePhoneE164(input.destinationRaw, contact?.country || callerId.country || 'US');
    if (!normalized.valid) {
      throw createAppError(400, 'INVALID_OR_BLOCKED_DESTINATION', normalized.error || 'Destination rejected.');
    }

    const rateInfo = getRateForCountry(normalized.country);
    if (!rateInfo) {
      throw createAppError(
        403,
        'UNKNOWN_RATE_BLOCKED',
        `Outbound rate for destination country "${normalized.country}" is unknown. Call blocked for fraud prevention.`
      );
    }

    if (!callerId.permittedCountries.includes(normalized.country)) {
      throw createAppError(
        403,
        'COUNTRY_NOT_PERMITTED',
        `Caller ID ${callerId.phoneE164} (${callerId.providerId}) is not permitted by Ringly policy to call ${normalized.country}.`
      );
    }
    if (
      !callerId.providerPermittedCountries.includes(normalized.country) ||
      !providerConn.geoPermissionsConfigured.includes(normalized.country)
    ) {
      throw createAppError(
        403,
        'PROVIDER_GEO_BLOCKED',
        `Destination ${normalized.country} is blocked by ${callerId.providerId} provider geographic permissions.`
      );
    }

    const suppressed = db.suppressionEntries.find(
      (s) => s.workspaceId === input.workspaceId && s.phoneE164 === normalized.e164 && s.active
    );
    if (suppressed) {
      throw createAppError(
        403,
        'NUMBER_SUPPRESSED',
        `Destination ${normalized.e164} is on the workspace suppression list (${suppressed.reason}). No provider call was made.`
      );
    }

    const destTz = contact?.timezone || normalized.timezone;
    const hoursCheck = checkCallingHours(
      destTz,
      workspace.settings.callingHoursStart,
      workspace.settings.callingHoursEnd,
      workspace.settings.callingDays,
      now
    );
    if (!hoursCheck.allowed) {
      throw createAppError(403, 'OUTSIDE_CALLING_HOURS', hoursCheck.reason || 'Outside permitted calling hours.');
    }

    const windowMs = workspace.settings.recentlyContactedWindowHours * 3600_000;
    const recentCall = db.calls.find(
      (c) =>
        c.workspaceId === input.workspaceId &&
        c.direction === 'outbound' &&
        c.destinationE164 === normalized.e164 &&
        nowMs - new Date(c.startedAt).getTime() <= windowMs
    );
    const recentlyContactedWarning = Boolean(recentCall);
    if (recentlyContactedWarning && workspace.settings.recentlyContactedCooldownEnforced) {
      throw createAppError(
        429,
        'RECENTLY_CONTACTED_COOLDOWN',
        `This number was recently contacted within the ${workspace.settings.recentlyContactedWindowHours}h cooldown window.`
      );
    }

    const userOutboundCalls = db.calls.filter(
      (c) => c.workspaceId === input.workspaceId && c.userId === user.id && c.direction === 'outbound'
    );
    const callsLastMin = userOutboundCalls.filter((c) => nowMs - new Date(c.startedAt).getTime() <= 60_000).length;
    const callsLastHr = userOutboundCalls.filter((c) => nowMs - new Date(c.startedAt).getTime() <= 3600_000).length;
    const callsLastDay = userOutboundCalls.filter((c) => nowMs - new Date(c.startedAt).getTime() <= 86400_000).length;

    if (callsLastMin >= workspace.settings.callsPerMinuteLimit) {
      throw createAppError(429, 'RATE_LIMIT_MINUTE', `Calls per minute limit (${workspace.settings.callsPerMinuteLimit}) reached.`);
    }
    if (callsLastHr >= workspace.settings.callsPerHourLimit) {
      throw createAppError(429, 'RATE_LIMIT_HOUR', `Calls per hour limit (${workspace.settings.callsPerHourLimit}) reached.`);
    }
    if (callsLastDay >= workspace.settings.callsPerDayLimit) {
      throw createAppError(429, 'RATE_LIMIT_DAY', `Calls per day limit (${workspace.settings.callsPerDayLimit}) reached.`);
    }

    const maxDurationSec = workspace.settings.maxCallDurationSeconds;
    const estimatedHoldUsd = Number(((maxDurationSec / 60) * rateInfo.ratePerMinuteUsd).toFixed(4));
    const dayAgoMs = nowMs - 86400_000;
    const monthAgoMs = nowMs - 30 * 86400_000;

    const wsDaily = computeSpendUsd(db, workspace.id, null, dayAgoMs);
    const wsMonthly = computeSpendUsd(db, workspace.id, null, monthAgoMs);
    const usrDaily = computeSpendUsd(db, workspace.id, user.id, dayAgoMs);
    const usrMonthly = computeSpendUsd(db, workspace.id, user.id, monthAgoMs);

    if (wsDaily + estimatedHoldUsd > workspace.settings.workspaceDailySpendCapUsd) {
      throw createAppError(
        402,
        'WORKSPACE_DAILY_SPEND_CAP',
        `Workspace daily spending cap ($${workspace.settings.workspaceDailySpendCapUsd.toFixed(2)}) would be exceeded by this $${estimatedHoldUsd.toFixed(2)} reservation hold.`
      );
    }
    if (wsMonthly + estimatedHoldUsd > workspace.settings.workspaceMonthlySpendCapUsd) {
      throw createAppError(402, 'WORKSPACE_MONTHLY_SPEND_CAP', `Workspace monthly spending cap ($${workspace.settings.workspaceMonthlySpendCapUsd.toFixed(2)}) would be exceeded.`);
    }
    if (usrDaily + estimatedHoldUsd > workspace.settings.userDailySpendCapUsd) {
      throw createAppError(
        402,
        'USER_DAILY_SPEND_CAP',
        `Your daily spending cap ($${workspace.settings.userDailySpendCapUsd.toFixed(2)}) would be exceeded by this $${estimatedHoldUsd.toFixed(2)} hold.`
      );
    }
    if (usrMonthly + estimatedHoldUsd > workspace.settings.userMonthlySpendCapUsd) {
      throw createAppError(402, 'USER_MONTHLY_SPEND_CAP', `Your monthly spending cap ($${workspace.settings.userMonthlySpendCapUsd.toFixed(2)}) would be exceeded.`);
    }

    if (wsDaily + estimatedHoldUsd >= workspace.settings.workspaceDailySpendCapUsd * 0.85) {
      const wsAdmin = db.users.find((u) => u.workspaceId === workspace.id && u.role === 'ADMIN' && u.status === 'ACTIVE');
      if (wsAdmin) {
        persistAndEmitNotification(db, {
          workspaceId: workspace.id,
          userId: wsAdmin.id,
          event: 'SpendingLimitReached',
          title: 'Workspace daily spend approaching cap',
          message: `Current holds + spend at $${(wsDaily + estimatedHoldUsd).toFixed(2)} of $${workspace.settings.workspaceDailySpendCapUsd.toFixed(2)}.`,
          severity: 'warning',
          dedupeKey: `spend-warn-${new Date(nowMs).toISOString().slice(0, 10)}`,
          adminOnly: true,
        });
      }
    }

    const activeReservations = db.reservations.filter(
      (r) => r.workspaceId === workspace.id && UNRELEASED_RESERVATION_STATES.has(r.state)
    );

    if (activeReservations.find((r) => r.userId === user.id)) {
      throw createAppError(409, 'USER_ALREADY_ON_CALL', 'You already have an active or reserved outbound call.');
    }
    if (activeReservations.find((r) => r.callerIdId === callerId.id)) {
      throw createAppError(409, 'CALLER_ID_BUSY', `Caller ID ${callerId.phoneE164} is currently BUSY on another call. Choose a different caller ID.`);
    }
    if (activeReservations.find((r) => r.destinationE164 === normalized.e164)) {
      throw createAppError(409, 'DESTINATION_BUSY', `Another salesperson is already calling ${normalized.e164}. Duplicate concurrent dialing is blocked.`);
    }
    if (contact && activeReservations.find((r) => r.contactId === contact.id)) {
      throw createAppError(409, 'CONTACT_BUSY', `Contact ${contact.name} is already reserved on another outbound call.`);
    }

    const ttlSeconds = Math.min(60, Math.max(30, input.reservationTtlSeconds ?? 45));
    const reservation: Reservation = {
      id: `res_${crypto.randomUUID().slice(0, 12)}`,
      workspaceId: workspace.id,
      userId: user.id,
      callerIdId: callerId.id,
      providerConnectionId: providerConn.id,
      providerId: callerId.providerId,
      contactId: contact?.id ?? null,
      destinationE164: normalized.e164,
      destinationCountry: normalized.country,
      state: 'reserved',
      estimatedRatePerMinuteUsd: rateInfo.ratePerMinuteUsd,
      maxDurationSeconds: maxDurationSec,
      heldAmountUsd: estimatedHoldUsd,
      actualCostUsd: null,
      providerCallId: null,
      callId: null,
      expiresAt: new Date(nowMs + ttlSeconds * 1000).toISOString(),
      initiatingAt: null,
      activatedAt: null,
      releasedAt: null,
      releaseReason: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    db.reservations.push(reservation);

    const policy =
      db.recordingPolicies.find((p) => p.workspaceId === workspace.id && p.jurisdiction === normalized.jurisdiction) ||
      db.recordingPolicies.find((p) => p.workspaceId === workspace.id && p.jurisdiction === 'DEFAULT')!;

    broadcastDomainEvent({
      event: 'CallerIDReserved',
      workspaceId: workspace.id,
      publicToWorkspace: true,
      payload: {
        reservationId: reservation.id,
        callerIdId: callerId.id,
        state: 'reserved',
        reservedByName: user.name,
        expiresAt: reservation.expiresAt,
      },
    });

    return {
      reservation,
      destinationE164: normalized.e164,
      destinationCountry: normalized.country,
      destinationTimezone: destTz,
      jurisdiction: normalized.jurisdiction,
      recentlyContactedWarning,
      recentlyContactedAt: recentCall?.startedAt ?? null,
      recordingPolicy: {
        enabled: policy.enabled && policy.consentMethod !== 'disabled',
        method: policy.consentMethod,
        jurisdiction: policy.jurisdiction,
        version: policy.version,
        announcementText: policy.announcementText,
      },
    };
  });
}

export async function initiateCallFromReservation(
  store: RinglyStore,
  input: {
    workspaceId: string;
    userId: string;
    reservationId: string;
    tamperedDestinationE164?: string;
    tamperedCallerIdId?: string;
    recordingRequested?: boolean;
    consentDecision?: 'granted' | 'refused' | 'pending';
    dtmfDigit?: string;
    simulateLostProviderResponse?: boolean;
    webhookBaseUrl: string;
  }
): Promise<{ call: CallRecord; reservation: Reservation }> {
  const prep = await store.withTransaction((db) => {
    const reservation = db.reservations.find(
      (r) => r.id === input.reservationId && r.workspaceId === input.workspaceId
    );
    if (!reservation) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
    if (reservation.userId !== input.userId) {
      throw createAppError(403, 'RESERVATION_FORBIDDEN', 'You do not own this call reservation.');
    }

    if (input.tamperedDestinationE164 && input.tamperedDestinationE164 !== reservation.destinationE164) {
      appendAudit(db, {
        workspaceId: input.workspaceId,
        actor: db.users.find((u) => u.id === input.userId) ?? null,
        action: 'security.tampered_call_request_blocked',
        resourceType: 'reservation',
        resourceId: reservation.id,
        metadata: {
          field: 'destinationE164',
          authorized: reservation.destinationE164,
          attempted: input.tamperedDestinationE164,
        },
      });
      throw createAppError(400, 'TAMPERED_DESTINATION_REJECTED', 'Destination cannot be changed after authorization. Request rejected.');
    }
    if (input.tamperedCallerIdId && input.tamperedCallerIdId !== reservation.callerIdId) {
      appendAudit(db, {
        workspaceId: input.workspaceId,
        actor: db.users.find((u) => u.id === input.userId) ?? null,
        action: 'security.tampered_call_request_blocked',
        resourceType: 'reservation',
        resourceId: reservation.id,
        metadata: {
          field: 'callerIdId',
          authorized: reservation.callerIdId,
          attempted: input.tamperedCallerIdId,
        },
      });
      throw createAppError(400, 'TAMPERED_CALLER_ID_REJECTED', 'Caller ID cannot be changed after authorization. Request rejected.');
    }

    if (reservation.state !== 'reserved') {
      throw createAppError(409, 'RESERVATION_INVALID_STATE', `Reservation is in state "${reservation.state}" and cannot be initiated again.`);
    }

    if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
      reservation.state = 'expired';
      reservation.releasedAt = new Date().toISOString();
      reservation.releaseReason = 'expired_before_initiation';
      reservation.updatedAt = new Date().toISOString();
      throw createAppError(409, 'RESERVATION_EXPIRED', 'Call authorization reservation expired. No provider call was placed. Request new authorization.');
    }

    const user = db.users.find((u) => u.id === input.userId)!;
    const callerId = db.callerIds.find((c) => c.id === reservation.callerIdId)!;
    const providerConn = db.providerConnections.find((p) => p.id === reservation.providerConnectionId)!;
    const contact = reservation.contactId ? db.contacts.find((c) => c.id === reservation.contactId) : undefined;
    const normalized = normalizePhoneE164(reservation.destinationE164, reservation.destinationCountry);
    const policy =
      db.recordingPolicies.find((p) => p.workspaceId === reservation.workspaceId && p.jurisdiction === normalized.jurisdiction) ||
      db.recordingPolicies.find((p) => p.workspaceId === reservation.workspaceId && p.jurisdiction === 'DEFAULT')!;

    const policyAllowsRecording = policy.enabled && policy.consentMethod !== 'disabled';
    const wantsRecording = Boolean(input.recordingRequested && policyAllowsRecording);
    let consentStatus: NonNullable<CallRecord['consent']>['consentStatus'] = 'not_required';
    let shouldRecordNow = false;

    if (!policyAllowsRecording) {
      consentStatus = policy.jurisdiction === 'DEFAULT' ? 'unknown_blocked' : 'not_required';
      shouldRecordNow = false;
    } else if (wantsRecording) {
      if (input.consentDecision === 'refused') {
        consentStatus = 'refused';
        shouldRecordNow = false;
      } else if (policy.consentMethod === 'announcement_only') {
        consentStatus = 'granted';
        shouldRecordNow = true;
      } else if (policy.consentMethod === 'dtmf_keypress' || policy.consentMethod === 'verbal_logged') {
        if (input.consentDecision === 'granted') {
          consentStatus = 'granted';
          shouldRecordNow = true;
        } else {
          consentStatus = 'pending';
          shouldRecordNow = false;
        }
      }
    }

    const nowIso = new Date().toISOString();
    reservation.state = 'initiating';
    reservation.initiatingAt = nowIso;
    reservation.updatedAt = nowIso;

    const callId = `call_${crypto.randomUUID().slice(0, 10)}`;
    reservation.callId = callId;

    const categorySnapshot = contact?.categoryId
      ? db.categories.find((c) => c.id === contact.categoryId)?.name ?? contact.categoryNameSnapshot ?? null
      : null;

    const call: CallRecord = {
      id: callId,
      workspaceId: reservation.workspaceId,
      reservationId: reservation.id,
      direction: 'outbound',
      userId: user.id,
      userName: user.name,
      userNameSnapshot: user.name,
      contactId: contact?.id ?? null,
      contactName: contact?.name ?? reservation.destinationE164,
      contactNameSnapshot: contact?.name ?? reservation.destinationE164,
      companyName: contact?.company ?? '',
      companyNameSnapshot: contact?.company ?? '',
      categoryId: contact?.categoryId ?? null,
      categoryNameSnapshot: categorySnapshot,
      callerIdId: callerId.id,
      callerIdE164: callerId.phoneE164,
      providerId: callerId.providerId,
      providerConnectionId: providerConn.id,
      providerCallId: null,
      destinationE164: reservation.destinationE164,
      destinationCountry: reservation.destinationCountry,
      status: 'initiating',
      statusHistory: [{ status: 'initiating', source: 'backend', at: nowIso }],
      startedAt: nowIso,
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      outcome: null,
      privateNotes: '',
      estimatedRatePerMinuteUsd: reservation.estimatedRatePerMinuteUsd,
      heldAmountUsd: reservation.heldAmountUsd,
      actualCostUsd: null,
      billedReconciled: false,
      recording: shouldRecordNow
        ? {
            id: `rec_${crypto.randomUUID().slice(0, 8)}`,
            providerRecordingId: null,
            controlId: `ctrl_${crypto.randomUUID().slice(0, 8)}`,
            status: 'recording',
            durationSeconds: 0,
            format: 'webm',
            channels: 'mono',
            hasRealAudio: false,
            startedAt: nowIso,
            segments: [],
            events: [{ type: 'start', at: nowIso, detail: 'Recording started with call' }],
            retentionExpiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
            createdAt: nowIso,
            stoppedConfirmedAt: null,
            deletedAt: null,
          }
        : {
            id: `rec_${crypto.randomUUID().slice(0, 8)}`,
            providerRecordingId: null,
            controlId: null,
            status: consentStatus === 'pending' ? 'awaiting_consent' : 'disabled',
            durationSeconds: 0,
            format: 'webm',
            channels: 'mono',
            hasRealAudio: false,
            startedAt: null,
            segments: [],
            events: [],
            retentionExpiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
            createdAt: nowIso,
            stoppedConfirmedAt: null,
            deletedAt: null,
          },
      consent: {
        id: `con_${crypto.randomUUID().slice(0, 8)}`,
        jurisdiction: policy.jurisdiction,
        policyVersion: policy.version,
        method: policy.consentMethod,
        announcementId: policy.announcementText ? `ann_${crypto.randomUUID().slice(0, 6)}` : null,
        announcementPlayed: policyAllowsRecording,
        announcementPlayedAt: policyAllowsRecording ? nowIso : null,
        consentStatus,
        consentAt: consentStatus === 'granted' || consentStatus === 'refused' ? nowIso : null,
        confirmedBy: input.dtmfDigit ? `dtmf:${input.dtmfDigit}` : input.consentDecision === 'granted' ? user.name : null,
        dtmfDigit: input.dtmfDigit ?? null,
        recordingStartedAt: shouldRecordNow ? nowIso : null,
        recordingStoppedAt: null,
      },
      deletedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.calls.unshift(call);

    let creds: Record<string, string> | null = null;
    if (providerConn.encryptedCredentials) {
      try {
        creds = JSON.parse(decryptSecret(providerConn.encryptedCredentials)) as Record<string, string>;
      } catch {
        creds = null;
      }
    }

    return { reservation, call, callerId, providerConn, creds, shouldRecordNow, policy };
  });

  if (input.simulateLostProviderResponse) {
    return store.withTransaction((db) => {
      const res = db.reservations.find((r) => r.id === prep.reservation.id)!;
      const call = db.calls.find((c) => c.id === prep.call.id)!;
      const nowIso = new Date().toISOString();
      res.state = 'uncertain';
      res.updatedAt = nowIso;
      call.statusHistory.push({
        status: 'uncertain',
        source: 'reconciliation',
        detail: 'Provider response timed out — reservation held until verified.',
        at: nowIso,
      });
      const admin = db.users.find((u) => u.workspaceId === res.workspaceId && u.role === 'ADMIN' && u.status === 'ACTIVE');
      if (admin) {
        persistAndEmitNotification(db, {
          workspaceId: res.workspaceId,
          userId: admin.id,
          event: 'CallFailed',
          title: 'Uncertain provider response — reservation held',
          message: `Call to ${res.destinationE164} on ${res.providerId} lost response. Verify with provider before manual release.`,
          severity: 'error',
          resourceType: 'reservation',
          resourceId: res.id,
          adminOnly: true,
        });
      }
      return { call, reservation: res };
    });
  }

  const adapter = getProviderAdapter(prep.callerId.providerId);
  const providerResult = await adapter.initiateServerControlledCall({
    reservationId: prep.reservation.id,
    callerIdE164: prep.callerId.phoneE164,
    destinationE164: prep.reservation.destinationE164,
    maxDurationSeconds: prep.reservation.maxDurationSeconds,
    webhookBaseUrl: input.webhookBaseUrl,
    recordEnabled: prep.shouldRecordNow,
    consentAnnouncementText: prep.policy.announcementText,
    credentials: prep.creds,
    mode: prep.providerConn.mode,
  });

  return store.withTransaction((db) => {
    const res = db.reservations.find((r) => r.id === prep.reservation.id)!;
    const call = db.calls.find((c) => c.id === prep.call.id)!;
    const nowIso = new Date().toISOString();

    if (providerResult.accepted) {
      res.state = 'active';
      res.activatedAt = nowIso;
      res.providerCallId = providerResult.providerCallId ?? null;
      res.updatedAt = nowIso;

      call.status = providerResult.status === 'ringing' ? 'ringing' : 'connected';
      call.providerCallId = providerResult.providerCallId ?? null;
      call.statusHistory.push({
        status: call.status,
        source: 'backend',
        detail: providerResult.simulated ? 'WebRTC session authorized' : 'Provider confirmed call initiation',
        at: nowIso,
      });
      if (call.recording && providerResult.controlId) {
        call.recording.controlId = providerResult.controlId;
      }

      broadcastDomainEvent({
        event: 'CallStarted',
        workspaceId: res.workspaceId,
        userId: res.userId,
        payload: { call },
      });
    } else if (providerResult.status === 'uncertain') {
      res.state = 'uncertain';
      res.updatedAt = nowIso;
      call.statusHistory.push({ status: 'uncertain', source: 'backend', detail: providerResult.errorMessage, at: nowIso });
    } else {
      res.state = 'released';
      res.releasedAt = nowIso;
      res.releaseReason = providerResult.errorCode || 'provider_rejected';
      res.actualCostUsd = 0;
      res.updatedAt = nowIso;

      call.status = 'failed';
      call.endedAt = nowIso;
      call.actualCostUsd = 0;
      call.statusHistory.push({
        status: 'failed',
        source: 'backend',
        detail: providerResult.errorMessage || 'Provider rejected call request',
        at: nowIso,
      });

      broadcastDomainEvent({
        event: 'CallerIDReleased',
        workspaceId: res.workspaceId,
        publicToWorkspace: true,
        payload: { reservationId: res.id, callerIdId: res.callerIdId, state: 'released' },
      });
    }

    return { call, reservation: res };
  });
}

export async function completeCallAndLogOutcome(
  store: RinglyStore,
  input: {
    workspaceId: string;
    user: User;
    callId: string;
    outcome: CallOutcome;
    privateNotes?: string;
    durationSeconds?: number;
    callbackDueAt?: string;
  }
): Promise<{ call: CallRecord; followUp: FollowUp | null; suppressed: boolean }> {
  return store.withTransaction((db) => {
    const call = db.calls.find((c) => c.id === input.callId && c.workspaceId === input.workspaceId && !c.deletedAt);
    if (!call) throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
    if (input.user.role !== 'ADMIN' && call.userId !== input.user.id) {
      throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const dur = Math.max(
      0,
      input.durationSeconds ??
        (call.durationSeconds || Math.round((now.getTime() - new Date(call.startedAt).getTime()) / 1000))
    );

    call.durationSeconds = dur;
    call.outcome = input.outcome;
    if (input.privateNotes !== undefined) call.privateNotes = input.privateNotes;
    if (!call.endedAt) call.endedAt = nowIso;
    if (!TERMINAL_CALL_STATUSES.has(call.status)) {
      call.status =
        input.outcome === 'no_answer'
          ? 'missed'
          : input.outcome === 'voicemail'
          ? 'voicemail'
          : 'completed';
    }
    call.actualCostUsd = Number(((dur / 60) * call.estimatedRatePerMinuteUsd).toFixed(4));
    call.billedReconciled = true;
    call.updatedAt = nowIso;
    call.statusHistory.push({
      status: call.status,
      source: 'backend',
      detail: `Outcome logged: ${input.outcome}`,
      at: nowIso,
    });

    if (call.recording) {
      const segDur = (call.recording.segments || []).reduce((acc, s) => acc + (s.durationSeconds || 0), 0);
      if (call.recording.status === 'recording' || call.recording.status === 'paused') {
        call.recording.status = 'completed';
        call.recording.stoppedConfirmedAt = call.recording.stoppedConfirmedAt || nowIso;
        call.recording.events = call.recording.events || [];
        call.recording.events.push({ type: 'stop', at: nowIso, detail: 'Finalized on call completion' });
      }
      if (segDur > 0) {
        call.recording.durationSeconds = Math.max(call.recording.durationSeconds, Math.round(segDur));
      } else if (call.recording.status === 'completed' && call.recording.durationSeconds === 0) {
        call.recording.durationSeconds = Math.max(0, dur - 3);
      }
    }

    if (call.reservationId) {
      const res = db.reservations.find((r) => r.id === call.reservationId);
      if (res && UNRELEASED_RESERVATION_STATES.has(res.state)) {
        res.state = 'released';
        res.actualCostUsd = call.actualCostUsd;
        res.releasedAt = nowIso;
        res.releaseReason = 'call_completed';
        res.updatedAt = nowIso;

        broadcastDomainEvent({
          event: 'CallerIDReleased',
          workspaceId: res.workspaceId,
          publicToWorkspace: true,
          payload: { reservationId: res.id, callerIdId: res.callerIdId, state: 'released' },
        });
      }
    }

    const contact = call.contactId ? db.contacts.find((c) => c.id === call.contactId) : undefined;
    if (contact) {
      contact.lastContactedAt = nowIso;
      if (input.outcome === 'meeting_booked') contact.stage = 'Meeting';
      else if (input.outcome === 'talked_no_booking' || input.outcome === 'callback') contact.stage = 'Follow-up';
      else if (
        input.outcome === 'not_interested' ||
        input.outcome === 'no_fit' ||
        input.outcome === 'wrong_number' ||
        input.outcome === 'asked_not_to_call'
      ) {
        contact.stage = 'Closed';
      } else if (contact.stage === 'New') {
        contact.stage = 'Contacted';
      }
      contact.updatedAt = nowIso;

      broadcastDomainEvent({
        event: 'ContactUpdated',
        workspaceId: call.workspaceId,
        publicToWorkspace: true,
        payload: { contactId: contact.id, lastContactedAt: nowIso, stage: contact.stage },
      });
    }

    let followUp: FollowUp | null = null;
    let suppressed = false;

    const scheduleFollowUp = (daysAhead: number, title: string, customIso?: string) => {
      const dueAt = customIso || new Date(now.getTime() + daysAhead * 86400_000).toISOString();
      const fu: FollowUp = {
        id: `fu_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: call.workspaceId,
        userId: call.userId,
        contactId: call.contactId,
        contactName: call.contactName,
        companyName: call.companyName,
        phoneE164: call.destinationE164,
        callId: call.id,
        categoryId: call.categoryId,
        categoryNameSnapshot: call.categoryNameSnapshot ?? null,
        ownerNameSnapshot: call.userNameSnapshot || input.user.name,
        title,
        outcomeTrigger: input.outcome,
        dueAt,
        timezone: input.user.timezone || 'UTC',
        status: 'pending',
        notes: input.privateNotes ?? '',
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.followUps.unshift(fu);
      followUp = fu;
      broadcastDomainEvent({
        event: 'FollowUpCreated',
        workspaceId: call.workspaceId,
        userId: call.userId,
        payload: { followUp: fu },
      });
    };

    switch (input.outcome) {
      case 'no_answer':
        scheduleFollowUp(2, `Retry call: ${call.contactName} (No answer)`);
        break;
      case 'voicemail':
        scheduleFollowUp(2, `Follow up voicemail: ${call.contactName}`);
        break;
      case 'gatekeeper':
        scheduleFollowUp(3, `Bypass gatekeeper retry: ${call.contactName}`);
        break;
      case 'talked_no_booking':
        scheduleFollowUp(2, `Send recap & retry booking: ${call.contactName}`);
        break;
      case 'callback':
        scheduleFollowUp(1, `Scheduled callback: ${call.contactName}`, input.callbackDueAt);
        break;
      case 'meeting_booked':
        scheduleFollowUp(1, `Meeting booked reminder: ${call.contactName}`, input.callbackDueAt);
        persistAndEmitNotification(db, {
          workspaceId: call.workspaceId,
          userId: call.userId,
          event: 'MeetingBooked',
          title: `Meeting booked with ${call.contactName}`,
          message: `${call.companyName || call.destinationE164} moved to Meeting stage.`,
          severity: 'success',
          resourceType: 'call',
          resourceId: call.id,
        });
        break;
      case 'asked_not_to_call': {
        suppressed = true;
        const alreadySuppressed = db.suppressionEntries.some(
          (s) => s.workspaceId === call.workspaceId && s.phoneE164 === call.destinationE164 && s.active
        );
        if (!alreadySuppressed) {
          db.suppressionEntries.unshift({
            id: `sup_${crypto.randomUUID().slice(0, 8)}`,
            workspaceId: call.workspaceId,
            phoneE164: call.destinationE164,
            reason: 'ASKED_NOT_TO_CALL',
            note: 'Automatically added from call outcome "Asked not to call".',
            addedByUserId: input.user.id,
            addedByName: input.user.name,
            externalLegalBlock: false,
            active: true,
            removedByUserId: null,
            removedReason: null,
            removedAt: null,
            createdAt: nowIso,
          });
        }
        appendAudit(db, {
          workspaceId: call.workspaceId,
          actor: input.user,
          action: 'suppression.auto_added_opt_out',
          resourceType: 'suppression',
          resourceId: call.destinationE164,
          metadata: { callId: call.id, reason: 'ASKED_NOT_TO_CALL' },
        });
        break;
      }
      case 'not_interested':
      case 'no_fit':
      case 'wrong_number':
        break;
    }

    broadcastDomainEvent({
      event: 'CallCompleted',
      workspaceId: call.workspaceId,
      userId: call.userId,
      payload: { call },
    });

    return { call, followUp, suppressed };
  });
}

export async function routeIncomingCall(
  store: RinglyStore,
  input: {
    workspaceId: string;
    fromRaw: string;
    toCallerIdE164: string;
    providerId: ProviderId;
  }
) {
  return store.withTransaction((db) => {
    const ws = db.workspaces.find((w) => w.id === input.workspaceId);
    if (!ws) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const fromNorm = normalizePhoneE164(input.fromRaw, 'US');
    const callerId = db.callerIds.find((c) => c.workspaceId === ws.id && c.phoneE164 === input.toCallerIdE164);

    const lastOutbound = db.calls
      .filter(
        (c) =>
          c.workspaceId === ws.id &&
          c.direction === 'outbound' &&
          c.destinationE164 === (fromNorm.e164 || input.fromRaw) &&
          (!callerId || c.callerIdId === callerId.id)
      )
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0];

    let targetUser: User | undefined;
    let routingReason = '';
    if (lastOutbound) {
      const candidate = db.users.find(
        (u) => u.id === lastOutbound.userId && u.workspaceId === ws.id && u.status === 'ACTIVE' && !u.deletedAt
      );
      if (candidate) {
        targetUser = candidate;
        routingReason = `Matched most recent outbound call by ${candidate.name} to ${lastOutbound.destinationE164} from ${lastOutbound.callerIdE164}.`;
      }
    }

    if (!targetUser && ws.settings.incomingFallbackUserId) {
      targetUser = db.users.find(
        (u) => u.id === ws.settings.incomingFallbackUserId && u.workspaceId === ws.id && u.status === 'ACTIVE' && !u.deletedAt
      );
      if (targetUser) routingReason = `Routed to workspace fallback user (${targetUser.name}).`;
    }

    if (!targetUser) {
      targetUser =
        db.users.find((u) => u.id === ws.ownerUserId && u.status === 'ACTIVE') ||
        db.users.find((u) => u.workspaceId === ws.id && u.role === 'ADMIN' && u.status === 'ACTIVE');
      routingReason = targetUser
        ? `No prior outbound rep matched; routed to default workspace Admin (${targetUser.name}).`
        : 'No active recipient available; directed to voicemail.';
    }

    if (!targetUser) throw createAppError(404, 'NO_ROUTING_TARGET', 'No active user available for incoming callback.');

    const nowIso = new Date().toISOString();
    const contact = db.contacts.find((c) => c.workspaceId === ws.id && c.phoneE164 === fromNorm.e164);

    persistAndEmitNotification(db, {
      workspaceId: ws.id,
      userId: targetUser.id,
      event: 'IncomingCall',
      title: `Incoming callback from ${contact?.name || fromNorm.e164 || input.fromRaw}`,
      message: routingReason,
      severity: 'info',
      resourceType: 'incoming_call',
    });

    db.calls.unshift({
      id: `call_in_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId: ws.id,
      reservationId: null,
      direction: 'inbound',
      userId: targetUser.id,
      userName: targetUser.name,
      userNameSnapshot: targetUser.name,
      contactId: contact?.id ?? null,
      contactName: contact?.name ?? (fromNorm.e164 || input.fromRaw),
      contactNameSnapshot: contact?.name ?? (fromNorm.e164 || input.fromRaw),
      companyName: contact?.company ?? '',
      companyNameSnapshot: contact?.company ?? '',
      categoryId: contact?.categoryId ?? null,
      categoryNameSnapshot: contact?.categoryId
        ? db.categories.find((c) => c.id === contact.categoryId)?.name ?? contact.categoryNameSnapshot ?? null
        : null,
      callerIdId: callerId?.id ?? '',
      callerIdE164: input.toCallerIdE164,
      providerId: input.providerId,
      providerConnectionId: callerId?.providerConnectionId ?? '',
      providerCallId: `in_${crypto.randomUUID().slice(0, 8)}`,
      destinationE164: fromNorm.e164 || input.fromRaw,
      destinationCountry: fromNorm.country || 'US',
      status: 'ringing',
      statusHistory: [{ status: 'ringing', source: 'webhook', detail: routingReason, at: nowIso }],
      startedAt: nowIso,
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      outcome: null,
      privateNotes: '',
      estimatedRatePerMinuteUsd: 0,
      heldAmountUsd: 0,
      actualCostUsd: 0,
      billedReconciled: true,
      recording: null,
      consent: null,
      callbackRoutingReason: routingReason,
      deletedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    return {
      routedUserId: targetUser.id,
      routedUserName: targetUser.name,
      routingReason,
      didNotBlockOutboundReservation: true as const,
      voicemailOnly: false,
    };
  });
}

export async function manualReleaseReservation(
  store: RinglyStore,
  workspaceId: string,
  adminUser: User,
  reservationId: string,
  reason: string
): Promise<Reservation> {
  if (adminUser.role !== 'ADMIN') {
    throw createAppError(403, 'ADMIN_REQUIRED', 'Only Admin can manually release a reservation.');
  }
  return store.withTransaction((db) => {
    const res = db.reservations.find((r) => r.id === reservationId && r.workspaceId === workspaceId);
    if (!res) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
    if (!UNRELEASED_RESERVATION_STATES.has(res.state)) return res;
    const prevState = res.state;
    const nowIso = new Date().toISOString();
    res.state = 'released';
    res.releasedAt = nowIso;
    res.releaseReason = `manual_admin_release:${reason}`;
    res.updatedAt = nowIso;

    appendAudit(db, {
      workspaceId,
      actor: adminUser,
      action: 'reservation.manual_release',
      resourceType: 'reservation',
      resourceId: res.id,
      metadata: { previousState: prevState, reason, callerIdId: res.callerIdId },
    });

    broadcastDomainEvent({
      event: 'CallerIDReleased',
      workspaceId,
      publicToWorkspace: true,
      payload: { reservationId: res.id, callerIdId: res.callerIdId, state: 'released' },
    });

    return res;
  });
}

export async function runReservationExpiryJob(store: RinglyStore): Promise<number> {
  return store.withTransaction((db) => {
    const nowMs = Date.now();
    let expiredCount = 0;
    for (const r of db.reservations) {
      if (r.state === 'reserved' && new Date(r.expiresAt).getTime() <= nowMs) {
        r.state = 'expired';
        r.releasedAt = new Date(nowMs).toISOString();
        r.releaseReason = 'ttl_expired';
        r.updatedAt = new Date(nowMs).toISOString();
        expiredCount += 1;

        broadcastDomainEvent({
          event: 'CallerIDReleased',
          workspaceId: r.workspaceId,
          publicToWorkspace: true,
          payload: { reservationId: r.id, callerIdId: r.callerIdId, state: 'expired' },
        });
      }
    }
    db.jobRuns.unshift({
      id: `job_${crypto.randomUUID().slice(0, 8)}`,
      jobName: 'reservation_expiry',
      status: 'ok',
      processedCount: expiredCount,
      detail: `Expired ${expiredCount} stale reserved hold(s); left initiating/active/uncertain untouched.`,
      ranAt: new Date(nowMs).toISOString(),
    });
    if (db.jobRuns.length > 200) db.jobRuns.length = 200;
    return expiredCount;
  });
}

export class CallService {
  constructor(private readonly store: RinglyStore) {}

  async authorize(workspaceId: string, userId: string, input: { callerIdId: string; destination: string; contactId?: string | null }) {
    const result = await authorizeAndReserveCall(this.store, {
      workspaceId,
      userId,
      callerIdId: input.callerIdId,
      destinationRaw: input.destination,
      contactId: input.contactId,
    });
    const adapter = getProviderAdapter(result.reservation.providerId);
    const snap = await this.store.getSnapshot();
    const conn = snap.providerConnections.find(
      (p) => p.id === result.reservation.providerConnectionId && p.workspaceId === workspaceId
    );
    const browserToken = adapter.createBrowserToken(userId, workspaceId, conn?.mode === 'live' ? 'live' : 'sandbox');
    return { ...result, browserToken };
  }

  initiate(
    workspaceId: string,
    userId: string,
    webhookBaseUrl: string,
    input: {
      reservationId: string;
      destinationE164?: string;
      callerIdId?: string;
      recordingRequested?: boolean;
      consentDecision?: 'granted' | 'refused' | 'pending';
      dtmfDigit?: string;
      simulateLostProviderResponse?: boolean;
    }
  ) {
    return initiateCallFromReservation(this.store, {
      workspaceId,
      userId,
      reservationId: input.reservationId,
      tamperedDestinationE164: input.destinationE164,
      tamperedCallerIdId: input.callerIdId,
      recordingRequested: input.recordingRequested,
      consentDecision: input.consentDecision,
      dtmfDigit: input.dtmfDigit,
      simulateLostProviderResponse: input.simulateLostProviderResponse,
      webhookBaseUrl,
    });
  }

  complete(
    workspaceId: string,
    user: User,
    callId: string,
    input: { outcome: CallOutcome; privateNotes?: string; durationSeconds?: number; callbackDueAt?: string }
  ) {
    return completeCallAndLogOutcome(this.store, { workspaceId, user, callId, ...input });
  }

  async getById(workspaceId: string, user: User, callId: string) {
    const snap = await this.store.getSnapshot();
    const call = snap.calls.find(
      (c) => c.id === callId && c.workspaceId === workspaceId && !c.deletedAt
    );
    if (!call || (user.role !== 'ADMIN' && call.userId !== user.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Call not found.');
    }
    return call;
  }

  simulateIncoming(workspaceId: string, input: { from: string; toCallerIdE164: string; providerId: ProviderId }) {
    return routeIncomingCall(this.store, {
      workspaceId,
      fromRaw: input.from,
      toCallerIdE164: input.toCallerIdE164,
      providerId: input.providerId,
    });
  }

  async cancelReservation(workspaceId: string, user: User, reservationId: string) {
    return this.store.withTransaction((db) => {
      const r = db.reservations.find((x) => x.id === reservationId && x.workspaceId === workspaceId);
      if (!r) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      if (r.userId !== user.id && user.role !== 'ADMIN') {
        throw createAppError(403, 'FORBIDDEN', 'Cannot cancel another user reservation.');
      }
      if (r.state !== 'reserved') {
        throw createAppError(409, 'CANNOT_CANCEL_STATE', `Reservation in state "${r.state}" cannot be cancelled on timer/client cancel.`);
      }
      r.state = 'released';
      r.releasedAt = new Date().toISOString();
      r.releaseReason = 'user_cancelled_before_initiation';
      r.updatedAt = new Date().toISOString();
      broadcastDomainEvent({
        event: 'CallerIDReleased',
        workspaceId: r.workspaceId,
        publicToWorkspace: true,
        payload: { reservationId: r.id, callerIdId: r.callerIdId, state: 'released' },
      });
      return r;
    });
  }

  manualRelease(workspaceId: string, admin: User, reservationId: string, reason: string) {
    return manualReleaseReservation(this.store, workspaceId, admin, reservationId, reason);
  }
}
