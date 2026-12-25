import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import {
  asJson,
  asNullableJson,
  mapCallerIdRow,
  mapCallRow,
  mapContactRow,
  mapFollowUpRow,
  mapProviderConnectionRow,
  mapRecordingPolicyRow,
  mapReservationRow,
  mapUserRow,
  mapWorkspaceRow,
  toNum,
  type PrismaTx,
} from '../../database/mappers.ts';
import type {
  CallOutcome,
  CallRecord,
  FollowUp,
  ProviderId,
  Reservation,
  User,
} from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { decryptSecret } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { createAndEmitNotification } from '../../utils/notifications.ts';
import { checkCallingHours, getRateForCountry, normalizePhoneE164 } from '../../utils/phone.ts';
import { TERMINAL_CALL_STATUSES, UNRELEASED_RESERVATION_STATES } from './call.constants.ts';

const UNRELEASED_STATES_ARRAY = [...UNRELEASED_RESERVATION_STATES] as Array<
  'reserved' | 'initiating' | 'active' | 'uncertain'
>;

async function computeSpendUsdFromTx(
  tx: PrismaTx,
  workspaceId: string,
  userId: string | null,
  sinceDate: Date
): Promise<number> {
  const [unreleasedReservations, calls] = await Promise.all([
    tx.reservation.findMany({
      where: {
        workspaceId,
        ...(userId ? { userId } : {}),
        createdAt: { gte: sinceDate },
        state: { in: UNRELEASED_STATES_ARRAY },
      },
      select: { id: true, heldAmountUsd: true },
    }),
    tx.call.findMany({
      where: {
        workspaceId,
        direction: 'outbound',
        ...(userId ? { userId } : {}),
        startedAt: { gte: sinceDate },
      },
      select: { reservationId: true, actualCostUsd: true, heldAmountUsd: true },
    }),
  ]);

  const unreleasedIds = new Set(unreleasedReservations.map((r) => r.id));
  let total = 0;
  for (const r of unreleasedReservations) {
    total += toNum(r.heldAmountUsd);
  }
  for (const c of calls) {
    if (c.reservationId && unreleasedIds.has(c.reservationId)) continue;
    total += c.actualCostUsd !== null && c.actualCostUsd !== undefined ? toNum(c.actualCostUsd) : toNum(c.heldAmountUsd);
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
  deferBroadcast?: boolean;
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

async function authorizeAndReserveWithCredentials(
  store: RinglyStore,
  input: AuthorizeCallInput
): Promise<{ result: AuthorizeCallResult; encryptedCredentials: string | null; userName: string }> {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();

  return store.withWorkspaceLock(`workspace:${input.workspaceId}`, async (tx) => {
    const [wsRow, userRow, callerIdRow] = await Promise.all([
      tx.workspace.findUnique({ where: { id: input.workspaceId } }),
      tx.user.findFirst({
        where: { id: input.userId, workspaceId: input.workspaceId, status: 'ACTIVE', deletedAt: null },
      }),
      tx.callerIdNumber.findFirst({
        where: { id: input.callerIdId, workspaceId: input.workspaceId },
      }),
    ]);

    if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const workspace = mapWorkspaceRow(wsRow);

    if (workspace.outboundSuspended) {
      throw createAppError(
        403,
        'OUTBOUND_SUSPENDED',
        workspace.outboundSuspendedReason || 'Outbound calling is suspended for this workspace.'
      );
    }

    if (!userRow) throw createAppError(403, 'USER_INACTIVE', 'Your account is not active for outbound calling.');
    const user = mapUserRow(userRow);

    if (!callerIdRow) throw createAppError(404, 'CALLER_ID_NOT_FOUND', 'Caller ID not found in this workspace.');
    const callerId = mapCallerIdRow(callerIdRow);
    if (callerId.status !== 'active' || !callerId.outboundCapable) {
      throw createAppError(
        403,
        'CALLER_ID_UNAVAILABLE',
        `Caller ID ${callerId.phoneE164} is not active for outbound calls.`
      );
    }
    if (!callerId.approvedForOutbound) {
      throw createAppError(
        403,
        'CALLER_ID_NOT_APPROVED',
        `Admin must approve ${callerId.phoneE164} before outbound use.`
      );
    }
    // Global phone number availability for all workspace users (no individual assignments).

    const [providerConnRow, contactRow] = await Promise.all([
      tx.providerConnection.findFirst({
        where: { id: callerId.providerConnectionId, workspaceId: input.workspaceId },
      }),
      input.contactId
        ? tx.contact.findFirst({
            where: { id: input.contactId, workspaceId: input.workspaceId, archived: false },
          })
        : Promise.resolve(null),
    ]);

    if (!providerConnRow || !providerConnRow.enabled) {
      throw createAppError(403, 'PROVIDER_DISABLED', `Telephony provider ${callerId.providerId} is disabled.`);
    }
    const providerConn = mapProviderConnectionRow(providerConnRow);

    if (input.contactId && !contactRow) {
      throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found or archived.');
    }
    const contact = contactRow ? mapContactRow(contactRow) : undefined;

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

    const suppressed = await tx.suppressionEntry.findFirst({
      where: { workspaceId: input.workspaceId, phoneE164: normalized.e164, active: true },
      select: { reason: true },
    });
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

    const windowSince = new Date(nowMs - workspace.settings.recentlyContactedWindowHours * 3600_000);
    const minAgo = new Date(nowMs - 60_000);
    const hrAgo = new Date(nowMs - 3600_000);
    const dayAgo = new Date(nowMs - 86400_000);
    const monthAgo = new Date(nowMs - 30 * 86400_000);

    const [
      recentCall,
      callsLastMin,
      callsLastHr,
      callsLastDay,
      wsDaily,
      wsMonthly,
      usrDaily,
      usrMonthly,
      activeReservationRows,
      policyRows,
    ] = await Promise.all([
      tx.call.findFirst({
        where: {
          workspaceId: input.workspaceId,
          direction: 'outbound',
          destinationE164: normalized.e164,
          startedAt: { gte: windowSince },
        },
        orderBy: { startedAt: 'desc' },
        select: { startedAt: true },
      }),
      tx.call.count({
        where: {
          workspaceId: input.workspaceId,
          userId: user.id,
          direction: 'outbound',
          startedAt: { gte: minAgo },
        },
      }),
      tx.call.count({
        where: {
          workspaceId: input.workspaceId,
          userId: user.id,
          direction: 'outbound',
          startedAt: { gte: hrAgo },
        },
      }),
      tx.call.count({
        where: {
          workspaceId: input.workspaceId,
          userId: user.id,
          direction: 'outbound',
          startedAt: { gte: dayAgo },
        },
      }),
      computeSpendUsdFromTx(tx, workspace.id, null, dayAgo),
      computeSpendUsdFromTx(tx, workspace.id, null, monthAgo),
      computeSpendUsdFromTx(tx, workspace.id, user.id, dayAgo),
      computeSpendUsdFromTx(tx, workspace.id, user.id, monthAgo),
      tx.reservation.findMany({
        where: { workspaceId: workspace.id, state: { in: UNRELEASED_STATES_ARRAY } },
        select: { id: true, userId: true, callerIdId: true, destinationE164: true, contactId: true },
      }),
      tx.recordingPolicy.findMany({
        where: {
          workspaceId: workspace.id,
          jurisdiction: { in: [normalized.jurisdiction, 'DEFAULT'] },
        },
      }),
    ]);

    const recentlyContactedWarning = Boolean(recentCall);
    if (recentlyContactedWarning && workspace.settings.recentlyContactedCooldownEnforced) {
      throw createAppError(
        429,
        'RECENTLY_CONTACTED_COOLDOWN',
        `This number was recently contacted within the ${workspace.settings.recentlyContactedWindowHours}h cooldown window.`
      );
    }

    if (callsLastMin >= workspace.settings.callsPerMinuteLimit) {
      throw createAppError(
        429,
        'RATE_LIMIT_MINUTE',
        `Calls per minute limit (${workspace.settings.callsPerMinuteLimit}) reached.`
      );
    }
    if (callsLastHr >= workspace.settings.callsPerHourLimit) {
      throw createAppError(
        429,
        'RATE_LIMIT_HOUR',
        `Calls per hour limit (${workspace.settings.callsPerHourLimit}) reached.`
      );
    }
    if (callsLastDay >= workspace.settings.callsPerDayLimit) {
      throw createAppError(
        429,
        'RATE_LIMIT_DAY',
        `Calls per day limit (${workspace.settings.callsPerDayLimit}) reached.`
      );
    }

    const maxDurationSec = workspace.settings.maxCallDurationSeconds;
    const estimatedHoldUsd = Number(((maxDurationSec / 60) * rateInfo.ratePerMinuteUsd).toFixed(4));

    if (wsDaily + estimatedHoldUsd > workspace.settings.workspaceDailySpendCapUsd) {
      throw createAppError(
        402,
        'WORKSPACE_DAILY_SPEND_CAP',
        `Workspace daily spending cap ($${workspace.settings.workspaceDailySpendCapUsd.toFixed(2)}) would be exceeded by this $${estimatedHoldUsd.toFixed(2)} reservation hold.`
      );
    }
    if (wsMonthly + estimatedHoldUsd > workspace.settings.workspaceMonthlySpendCapUsd) {
      throw createAppError(
        402,
        'WORKSPACE_MONTHLY_SPEND_CAP',
        `Workspace monthly spending cap ($${workspace.settings.workspaceMonthlySpendCapUsd.toFixed(2)}) would be exceeded.`
      );
    }
    if (usrDaily + estimatedHoldUsd > workspace.settings.userDailySpendCapUsd) {
      throw createAppError(
        402,
        'USER_DAILY_SPEND_CAP',
        `Your daily spending cap ($${workspace.settings.userDailySpendCapUsd.toFixed(2)}) would be exceeded by this $${estimatedHoldUsd.toFixed(2)} hold.`
      );
    }
    if (usrMonthly + estimatedHoldUsd > workspace.settings.userMonthlySpendCapUsd) {
      throw createAppError(
        402,
        'USER_MONTHLY_SPEND_CAP',
        `Your monthly spending cap ($${workspace.settings.userMonthlySpendCapUsd.toFixed(2)}) would be exceeded.`
      );
    }

    if (wsDaily + estimatedHoldUsd >= workspace.settings.workspaceDailySpendCapUsd * 0.85) {
      const wsAdmin = await tx.user.findFirst({
        where: { workspaceId: workspace.id, role: 'ADMIN', status: 'ACTIVE', deletedAt: null },
        select: { id: true },
      });
      if (wsAdmin) {
        await createAndEmitNotification(tx, {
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

    if (activeReservationRows.find((r) => r.userId === user.id)) {
      throw createAppError(409, 'USER_ALREADY_ON_CALL', 'You already have an active or reserved outbound call.');
    }
    if (activeReservationRows.find((r) => r.callerIdId === callerId.id)) {
      throw createAppError(
        409,
        'CALLER_ID_BUSY',
        `Caller ID ${callerId.phoneE164} is currently BUSY on another call. Choose a different caller ID.`
      );
    }
    if (activeReservationRows.find((r) => r.destinationE164 === normalized.e164)) {
      throw createAppError(
        409,
        'DESTINATION_BUSY',
        `Another salesperson is already calling ${normalized.e164}. Duplicate concurrent dialing is blocked.`
      );
    }
    if (contact && activeReservationRows.find((r) => r.contactId === contact.id)) {
      throw createAppError(
        409,
        'CONTACT_BUSY',
        `Contact ${contact.name} is already reserved on another outbound call.`
      );
    }

    const ttlSeconds = Math.min(60, Math.max(30, input.reservationTtlSeconds ?? 60));
    const expiresAt = new Date(nowMs + ttlSeconds * 1000);
    const reservationRow = await tx.reservation.create({
      data: {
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
        expiresAt,
        initiatingAt: null,
        activatedAt: null,
        releasedAt: null,
        releaseReason: null,
        createdAt: now,
        updatedAt: now,
      },
    });
    const reservation = mapReservationRow(reservationRow);

    const policyRow =
      policyRows.find((p) => p.jurisdiction === normalized.jurisdiction) ||
      policyRows.find((p) => p.jurisdiction === 'DEFAULT');
    const policy = policyRow
      ? mapRecordingPolicyRow(policyRow)
      : {
          enabled: false,
          consentMethod: 'disabled' as const,
          jurisdiction: 'DEFAULT',
          version: 1,
          announcementText: '',
        };

    if (!input.deferBroadcast) {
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
    }

    return {
      result: {
        reservation,
        destinationE164: normalized.e164,
        destinationCountry: normalized.country,
        destinationTimezone: destTz,
        jurisdiction: normalized.jurisdiction,
        recentlyContactedWarning,
        recentlyContactedAt: recentCall ? recentCall.startedAt.toISOString() : null,
        recordingPolicy: {
          enabled: policy.enabled && policy.consentMethod !== 'disabled',
          method: policy.consentMethod,
          jurisdiction: policy.jurisdiction,
          version: policy.version,
          announcementText: policy.announcementText,
        },
      },
      encryptedCredentials: providerConn.encryptedCredentials ?? null,
      userName: user.name,
    };
  });
}

export async function authorizeAndReserveCall(
  store: RinglyStore,
  input: AuthorizeCallInput
): Promise<AuthorizeCallResult> {
  const { result } = await authorizeAndReserveWithCredentials(store, input);
  return result;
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
    webhookBaseUrl: string;
  }
): Promise<{ call: CallRecord; reservation: Reservation }> {
  const prep = await store.withWorkspaceLock(`workspace:${input.workspaceId}`, async (tx) => {
    const reservationRow = await tx.reservation.findFirst({
      where: { id: input.reservationId, workspaceId: input.workspaceId },
    });
    if (!reservationRow) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
    const reservation = mapReservationRow(reservationRow);
    if (reservation.userId !== input.userId) {
      throw createAppError(403, 'RESERVATION_FORBIDDEN', 'You do not own this call reservation.');
    }

    if (input.tamperedDestinationE164 && input.tamperedDestinationE164 !== reservation.destinationE164) {
      const actorRow = await tx.user.findUnique({ where: { id: input.userId } });
      await createAuditLog(tx, {
        workspaceId: input.workspaceId,
        actor: actorRow ? mapUserRow(actorRow) : null,
        action: 'security.tampered_call_request_blocked',
        resourceType: 'reservation',
        resourceId: reservation.id,
        metadata: {
          field: 'destinationE164',
          authorized: reservation.destinationE164,
          attempted: input.tamperedDestinationE164,
        },
      });
      throw createAppError(
        400,
        'TAMPERED_DESTINATION_REJECTED',
        'Destination cannot be changed after authorization. Request rejected.'
      );
    }
    if (input.tamperedCallerIdId && input.tamperedCallerIdId !== reservation.callerIdId) {
      const actorRow = await tx.user.findUnique({ where: { id: input.userId } });
      await createAuditLog(tx, {
        workspaceId: input.workspaceId,
        actor: actorRow ? mapUserRow(actorRow) : null,
        action: 'security.tampered_call_request_blocked',
        resourceType: 'reservation',
        resourceId: reservation.id,
        metadata: {
          field: 'callerIdId',
          authorized: reservation.callerIdId,
          attempted: input.tamperedCallerIdId,
        },
      });
      throw createAppError(
        400,
        'TAMPERED_CALLER_ID_REJECTED',
        'Caller ID cannot be changed after authorization. Request rejected.'
      );
    }

    if (reservation.state !== 'reserved') {
      throw createAppError(
        409,
        'RESERVATION_INVALID_STATE',
        `Reservation is in state "${reservation.state}" and cannot be initiated again.`
      );
    }

    if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
      const now = new Date();
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          state: 'expired',
          releasedAt: now,
          releaseReason: 'expired_before_initiation',
          updatedAt: now,
        },
      });
      throw createAppError(
        409,
        'RESERVATION_EXPIRED',
        'Call authorization reservation expired. No provider call was placed. Request new authorization.'
      );
    }

    const normalized = normalizePhoneE164(reservation.destinationE164, reservation.destinationCountry);
    const [userRow, callerIdRow, providerConnRow, contactRow, policyRows] = await Promise.all([
      tx.user.findUnique({ where: { id: input.userId } }),
      tx.callerIdNumber.findUnique({ where: { id: reservation.callerIdId } }),
      tx.providerConnection.findUnique({ where: { id: reservation.providerConnectionId } }),
      reservation.contactId ? tx.contact.findUnique({ where: { id: reservation.contactId } }) : Promise.resolve(null),
      tx.recordingPolicy.findMany({
        where: {
          workspaceId: reservation.workspaceId,
          jurisdiction: { in: [normalized.jurisdiction, 'DEFAULT'] },
        },
      }),
    ]);

    if (!userRow || !callerIdRow || !providerConnRow) {
      throw createAppError(404, 'RESERVATION_TARGET_MISSING', 'Associated user, caller ID, or provider missing.');
    }
    const user = mapUserRow(userRow);
    const callerId = mapCallerIdRow(callerIdRow);
    const providerConn = mapProviderConnectionRow(providerConnRow);
    const contact = contactRow ? mapContactRow(contactRow) : undefined;
    const policyRow =
      policyRows.find((p) => p.jurisdiction === normalized.jurisdiction) ||
      policyRows.find((p) => p.jurisdiction === 'DEFAULT');
    const policy = policyRow
      ? mapRecordingPolicyRow(policyRow)
      : {
          id: '',
          workspaceId: reservation.workspaceId,
          jurisdiction: 'DEFAULT',
          label: 'Default',
          version: 1,
          consentMethod: 'disabled' as const,
          announcementText: '',
          enabled: false,
          legalApprovalNote: '',
          updatedAt: new Date().toISOString(),
        };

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

    const now = new Date();
    const nowIso = now.toISOString();
    const callId = `call_${crypto.randomUUID().slice(0, 10)}`;

    const categoryRow = contact?.categoryId
      ? await tx.category.findUnique({ where: { id: contact.categoryId }, select: { name: true } })
      : null;
    const categorySnapshot = categoryRow?.name ?? contact?.categoryNameSnapshot ?? null;

    const recordingJson: CallRecord['recording'] = shouldRecordNow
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
        };

    const consentJson: CallRecord['consent'] = {
      id: `con_${crypto.randomUUID().slice(0, 8)}`,
      jurisdiction: policy.jurisdiction,
      policyVersion: policy.version,
      method: policy.consentMethod,
      announcementId: policy.announcementText ? `ann_${crypto.randomUUID().slice(0, 6)}` : null,
      announcementPlayed: policyAllowsRecording,
      announcementPlayedAt: policyAllowsRecording ? nowIso : null,
      consentStatus,
      consentAt: consentStatus === 'granted' || consentStatus === 'refused' ? nowIso : null,
      confirmedBy: input.dtmfDigit
        ? `dtmf:${input.dtmfDigit}`
        : input.consentDecision === 'granted'
        ? user.name
        : null,
      dtmfDigit: input.dtmfDigit ?? null,
      recordingStartedAt: shouldRecordNow ? nowIso : null,
      recordingStoppedAt: null,
    };

    const updatedResRow = await tx.reservation.update({
      where: { id: reservation.id },
      data: {
        state: 'initiating',
        initiatingAt: now,
        callId,
        updatedAt: now,
      },
    });

    const createdCallRow = await tx.call.create({
      data: {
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
        statusHistoryJson: asJson([{ status: 'initiating', source: 'backend', at: nowIso }]),
        startedAt: now,
        answeredAt: null,
        endedAt: null,
        durationSeconds: 0,
        outcome: null,
        privateNotes: '',
        estimatedRatePerMinuteUsd: reservation.estimatedRatePerMinuteUsd,
        heldAmountUsd: reservation.heldAmountUsd,
        actualCostUsd: null,
        billedReconciled: false,
        recordingJson: asNullableJson(recordingJson),
        consentJson: asNullableJson(consentJson),
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    });

    let creds: Record<string, string> | null = null;
    if (providerConn.encryptedCredentials) {
      try {
        creds = JSON.parse(decryptSecret(providerConn.encryptedCredentials)) as Record<string, string>;
      } catch {
        creds = null;
      }
    }

    return {
      reservation: mapReservationRow(updatedResRow),
      call: mapCallRow(createdCallRow),
      callerId,
      creds,
      shouldRecordNow,
      policy,
    };
  });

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
  });

  return store.withDbTransaction(async (tx) => {
    const [resRow, callRow] = await Promise.all([
      tx.reservation.findUnique({ where: { id: prep.reservation.id } }),
      tx.call.findUnique({ where: { id: prep.call.id } }),
    ]);
    if (!resRow || !callRow) {
      throw createAppError(404, 'CALL_NOT_FOUND', 'Call or reservation missing during confirmation.');
    }
    const currentCall = mapCallRow(callRow);
    const now = new Date();
    const nowIso = now.toISOString();

    if (providerResult.accepted) {
      const updatedRes = mapReservationRow(
        await tx.reservation.update({
          where: { id: resRow.id },
          data: {
            state: 'active',
            activatedAt: now,
            providerCallId: providerResult.providerCallId ?? null,
            updatedAt: now,
          },
        })
      );
      const nextStatus = providerResult.status === 'ringing' ? 'ringing' : 'initiating';
      const nextHistory = [
        ...currentCall.statusHistory,
        {
          status: nextStatus,
          source: 'backend' as const,
          detail: `Provider ${prep.callerId.providerId} confirmed live call initiation`,
          at: nowIso,
        },
      ];
      const nextRecording = currentCall.recording
        ? {
            ...currentCall.recording,
            controlId: providerResult.controlId ?? currentCall.recording.controlId,
          }
        : null;
      const updatedCall = mapCallRow(
        await tx.call.update({
          where: { id: callRow.id },
          data: {
            status: nextStatus,
            providerCallId: providerResult.providerCallId ?? null,
            statusHistoryJson: asJson(nextHistory),
            recordingJson: asNullableJson(nextRecording),
            updatedAt: now,
          },
        })
      );
      broadcastDomainEvent({
        event: 'CallStarted',
        workspaceId: updatedRes.workspaceId,
        userId: updatedRes.userId,
        payload: { call: updatedCall },
      });
      return { call: updatedCall, reservation: updatedRes };
    } else if (providerResult.status === 'uncertain') {
      const updatedRes = mapReservationRow(
        await tx.reservation.update({
          where: { id: resRow.id },
          data: { state: 'uncertain', updatedAt: now },
        })
      );
      const nextHistory = [
        ...currentCall.statusHistory,
        { status: 'uncertain', source: 'backend' as const, detail: providerResult.errorMessage, at: nowIso },
      ];
      const updatedCall = mapCallRow(
        await tx.call.update({
          where: { id: callRow.id },
          data: { statusHistoryJson: asJson(nextHistory), updatedAt: now },
        })
      );
      return {
        call: updatedCall,
        reservation: updatedRes,
        errorCode: providerResult.errorCode ?? 'PROVIDER_TIMEOUT',
        errorMessage: providerResult.errorMessage ?? 'Provider response timed out.',
      };
    } else {
      const updatedRes = mapReservationRow(
        await tx.reservation.update({
          where: { id: resRow.id },
          data: {
            state: 'released',
            releasedAt: now,
            releaseReason: providerResult.errorCode || 'provider_rejected',
            actualCostUsd: 0,
            updatedAt: now,
          },
        })
      );
      const nextHistory = [
        ...currentCall.statusHistory,
        {
          status: 'failed',
          source: 'backend' as const,
          detail: providerResult.errorMessage || 'Provider rejected call request',
          at: nowIso,
        },
      ];
      const updatedCall = mapCallRow(
        await tx.call.update({
          where: { id: callRow.id },
          data: {
            status: 'failed',
            endedAt: now,
            actualCostUsd: 0,
            statusHistoryJson: asJson(nextHistory),
            updatedAt: now,
          },
        })
      );
      broadcastDomainEvent({
        event: 'CallerIDReleased',
        workspaceId: updatedRes.workspaceId,
        publicToWorkspace: true,
        payload: { reservationId: updatedRes.id, callerIdId: updatedRes.callerIdId, state: 'released' },
      });
      return {
        call: updatedCall,
        reservation: updatedRes,
        errorCode: providerResult.errorCode ?? 'PROVIDER_REJECTED',
        errorMessage: providerResult.errorMessage ?? 'Provider rejected call request.',
      };
    }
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
  return store.withDbTransaction(async (tx) => {
    const callRow = await tx.call.findFirst({
      where: { id: input.callId, workspaceId: input.workspaceId, deletedAt: null },
    });
    if (!callRow) throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
    const call = mapCallRow(callRow);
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

    const nextStatus = TERMINAL_CALL_STATUSES.has(call.status)
      ? call.status
      : input.outcome === 'no_answer'
      ? 'missed'
      : input.outcome === 'voicemail'
      ? 'voicemail'
      : 'completed';
    const actualCostUsd = Number(((dur / 60) * call.estimatedRatePerMinuteUsd).toFixed(4));
    const nextHistory = [
      ...call.statusHistory,
      {
        status: nextStatus,
        source: 'backend' as const,
        detail: `Outcome logged: ${input.outcome}`,
        at: nowIso,
      },
    ];

    const nextRecording = call.recording ? { ...call.recording } : null;
    if (nextRecording) {
      const segDur = (nextRecording.segments || []).reduce((acc, s) => acc + (s.durationSeconds || 0), 0);
      if (nextRecording.status === 'recording' || nextRecording.status === 'paused') {
        nextRecording.status = 'completed';
        nextRecording.stoppedConfirmedAt = nextRecording.stoppedConfirmedAt || nowIso;
        nextRecording.events = [
          ...(nextRecording.events || []),
          { type: 'stop', at: nowIso, detail: 'Finalized on call completion' },
        ];
      }
      if (segDur > 0) {
        nextRecording.durationSeconds = Math.max(nextRecording.durationSeconds, Math.round(segDur));
      } else if (nextRecording.status === 'completed' && nextRecording.durationSeconds === 0) {
        nextRecording.durationSeconds = Math.max(0, dur - 3);
      }
    }

    const updatedCall = mapCallRow(
      await tx.call.update({
        where: { id: call.id },
        data: {
          durationSeconds: dur,
          outcome: input.outcome,
          ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
          endedAt: call.endedAt ? new Date(call.endedAt) : now,
          status: nextStatus,
          actualCostUsd,
          billedReconciled: true,
          statusHistoryJson: asJson(nextHistory),
          recordingJson: asNullableJson(nextRecording),
          updatedAt: now,
        },
      })
    );

    if (updatedCall.reservationId) {
      const res = await tx.reservation.findUnique({ where: { id: updatedCall.reservationId } });
      if (res && UNRELEASED_RESERVATION_STATES.has(res.state)) {
        await tx.reservation.update({
          where: { id: res.id },
          data: {
            state: 'released',
            actualCostUsd,
            releasedAt: now,
            releaseReason: 'call_completed',
            updatedAt: now,
          },
        });
        broadcastDomainEvent({
          event: 'CallerIDReleased',
          workspaceId: res.workspaceId,
          publicToWorkspace: true,
          payload: { reservationId: res.id, callerIdId: res.callerIdId, state: 'released' },
        });
      }
    }

    if (updatedCall.contactId) {
      const contact = await tx.contact.findUnique({ where: { id: updatedCall.contactId } });
      if (contact) {
        let nextStage = contact.stage;
        if (input.outcome === 'meeting_booked') nextStage = 'Meeting';
        else if (input.outcome === 'talked_no_booking' || input.outcome === 'callback') nextStage = 'Follow-up';
        else if (
          input.outcome === 'not_interested' ||
          input.outcome === 'no_fit' ||
          input.outcome === 'wrong_number' ||
          input.outcome === 'asked_not_to_call'
        ) {
          nextStage = 'Closed';
        } else if (contact.stage === 'New') {
          nextStage = 'Contacted';
        }

        await tx.contact.update({
          where: { id: contact.id },
          data: { lastContactedAt: now, stage: nextStage, updatedAt: now },
        });
        broadcastDomainEvent({
          event: 'ContactUpdated',
          workspaceId: updatedCall.workspaceId,
          publicToWorkspace: true,
          payload: { contactId: contact.id, lastContactedAt: nowIso, stage: nextStage },
        });
      }
    }

    let followUp: FollowUp | null = null;
    let suppressed = false;

    const scheduleFollowUp = async (daysAhead: number, title: string, customIso?: string) => {
      const dueDate = customIso ? new Date(customIso) : new Date(now.getTime() + daysAhead * 86400_000);
      const fuRow = await tx.followUp.create({
        data: {
          id: `fu_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId: updatedCall.workspaceId,
          userId: updatedCall.userId,
          contactId: updatedCall.contactId,
          contactName: updatedCall.contactName,
          companyName: updatedCall.companyName,
          phoneE164: updatedCall.destinationE164,
          callId: updatedCall.id,
          categoryId: updatedCall.categoryId,
          categoryNameSnapshot: updatedCall.categoryNameSnapshot ?? null,
          ownerNameSnapshot: updatedCall.userNameSnapshot || input.user.name,
          title,
          outcomeTrigger: input.outcome,
          dueAt: dueDate,
          timezone: input.user.timezone || 'UTC',
          status: 'pending',
          notes: input.privateNotes ?? '',
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      });
      followUp = mapFollowUpRow(fuRow);
      broadcastDomainEvent({
        event: 'FollowUpCreated',
        workspaceId: updatedCall.workspaceId,
        userId: updatedCall.userId,
        payload: { followUp },
      });
    };

    switch (input.outcome) {
      case 'no_answer':
        await scheduleFollowUp(2, `Retry call: ${updatedCall.contactName} (No answer)`);
        break;
      case 'voicemail':
        await scheduleFollowUp(2, `Follow up voicemail: ${updatedCall.contactName}`);
        break;
      case 'gatekeeper':
        await scheduleFollowUp(3, `Bypass gatekeeper retry: ${updatedCall.contactName}`);
        break;
      case 'talked_no_booking':
        await scheduleFollowUp(2, `Send recap & retry booking: ${updatedCall.contactName}`);
        break;
      case 'callback':
        await scheduleFollowUp(1, `Scheduled callback: ${updatedCall.contactName}`, input.callbackDueAt);
        break;
      case 'meeting_booked':
        await scheduleFollowUp(1, `Meeting booked reminder: ${updatedCall.contactName}`, input.callbackDueAt);
        await createAndEmitNotification(tx, {
          workspaceId: updatedCall.workspaceId,
          userId: updatedCall.userId,
          event: 'MeetingBooked',
          title: `Meeting booked with ${updatedCall.contactName}`,
          message: `${updatedCall.companyName || updatedCall.destinationE164} moved to Meeting stage.`,
          severity: 'success',
          resourceType: 'call',
          resourceId: updatedCall.id,
        });
        break;
      case 'asked_not_to_call': {
        suppressed = true;
        const alreadySuppressed = await tx.suppressionEntry.findFirst({
          where: { workspaceId: updatedCall.workspaceId, phoneE164: updatedCall.destinationE164, active: true },
          select: { id: true },
        });
        if (!alreadySuppressed) {
          await tx.suppressionEntry.create({
            data: {
              id: `sup_${crypto.randomUUID().slice(0, 8)}`,
              workspaceId: updatedCall.workspaceId,
              phoneE164: updatedCall.destinationE164,
              reason: 'ASKED_NOT_TO_CALL',
              note: 'Automatically added from call outcome "Asked not to call".',
              addedByUserId: input.user.id,
              addedByName: input.user.name,
              externalLegalBlock: false,
              active: true,
              removedByUserId: null,
              removedReason: null,
              removedAt: null,
              createdAt: now,
            },
          });
        }
        await createAuditLog(tx, {
          workspaceId: updatedCall.workspaceId,
          actor: input.user,
          action: 'suppression.auto_added_opt_out',
          resourceType: 'suppression',
          resourceId: updatedCall.destinationE164,
          metadata: { callId: updatedCall.id, reason: 'ASKED_NOT_TO_CALL' },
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
      workspaceId: updatedCall.workspaceId,
      userId: updatedCall.userId,
      payload: { call: updatedCall },
    });

    return { call: updatedCall, followUp, suppressed };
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
  return store.withDbTransaction(async (tx) => {
    const wsRow = await tx.workspace.findUnique({ where: { id: input.workspaceId } });
    if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const ws = mapWorkspaceRow(wsRow);

    const fromNorm = normalizePhoneE164(input.fromRaw, 'US');
    const lookupPhone = fromNorm.e164 || input.fromRaw;

    const callerId = await tx.callerIdNumber.findFirst({
      where: { workspaceId: ws.id, phoneE164: input.toCallerIdE164 },
    });

    const lastOutbound = await tx.call.findFirst({
      where: {
        workspaceId: ws.id,
        direction: 'outbound',
        destinationE164: lookupPhone,
        ...(callerId ? { callerIdId: callerId.id } : {}),
      },
      orderBy: { startedAt: 'desc' },
      select: { userId: true, destinationE164: true, callerIdE164: true },
    });

    let targetUser: User | undefined;
    let routingReason = '';
    if (lastOutbound) {
      const candidate = await tx.user.findFirst({
        where: { id: lastOutbound.userId, workspaceId: ws.id, status: 'ACTIVE', deletedAt: null },
      });
      if (candidate) {
        targetUser = mapUserRow(candidate);
        routingReason = `Matched most recent outbound call by ${candidate.name} to ${lastOutbound.destinationE164} from ${lastOutbound.callerIdE164}.`;
      }
    }

    if (!targetUser && ws.settings.incomingFallbackUserId) {
      const fallback = await tx.user.findFirst({
        where: {
          id: ws.settings.incomingFallbackUserId,
          workspaceId: ws.id,
          status: 'ACTIVE',
          deletedAt: null,
        },
      });
      if (fallback) {
        targetUser = mapUserRow(fallback);
        routingReason = `Routed to workspace fallback user (${fallback.name}).`;
      }
    }

    if (!targetUser) {
      const owner = ws.ownerUserId
        ? await tx.user.findFirst({
            where: { id: ws.ownerUserId, status: 'ACTIVE', deletedAt: null },
          })
        : null;
      const anyAdmin =
        owner ??
        (await tx.user.findFirst({
          where: { workspaceId: ws.id, role: 'ADMIN', status: 'ACTIVE', deletedAt: null },
        }));
      if (anyAdmin) {
        targetUser = mapUserRow(anyAdmin);
        routingReason = `No prior outbound rep matched; routed to default workspace Admin (${anyAdmin.name}).`;
      } else {
        routingReason = 'No active recipient available; directed to voicemail.';
      }
    }

    if (!targetUser) {
      throw createAppError(404, 'NO_ROUTING_TARGET', 'No active user available for incoming callback.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const contactRow = await tx.contact.findFirst({
      where: { workspaceId: ws.id, phoneE164: fromNorm.e164 || input.fromRaw },
    });
    const catRow = contactRow?.categoryId
      ? await tx.category.findUnique({ where: { id: contactRow.categoryId }, select: { name: true } })
      : null;

    await createAndEmitNotification(tx, {
      workspaceId: ws.id,
      userId: targetUser.id,
      event: 'IncomingCall',
      title: `Incoming callback from ${contactRow?.name || fromNorm.e164 || input.fromRaw}`,
      message: routingReason,
      severity: 'info',
      resourceType: 'incoming_call',
    });

    await tx.call.create({
      data: {
        id: `call_in_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: ws.id,
        reservationId: null,
        direction: 'inbound',
        userId: targetUser.id,
        userName: targetUser.name,
        userNameSnapshot: targetUser.name,
        contactId: contactRow?.id ?? null,
        contactName: contactRow?.name ?? (fromNorm.e164 || input.fromRaw),
        contactNameSnapshot: contactRow?.name ?? (fromNorm.e164 || input.fromRaw),
        companyName: contactRow?.company ?? '',
        companyNameSnapshot: contactRow?.company ?? '',
        categoryId: contactRow?.categoryId ?? null,
        categoryNameSnapshot: catRow?.name ?? contactRow?.categoryNameSnapshot ?? null,
        callerIdId: callerId?.id ?? '',
        callerIdE164: input.toCallerIdE164,
        providerId: input.providerId,
        providerConnectionId: callerId?.providerConnectionId ?? '',
        providerCallId: `in_${crypto.randomUUID().slice(0, 8)}`,
        destinationE164: fromNorm.e164 || input.fromRaw,
        destinationCountry: fromNorm.country || 'US',
        status: 'ringing',
        statusHistoryJson: asJson([{ status: 'ringing', source: 'webhook', detail: routingReason, at: nowIso }]),
        startedAt: now,
        answeredAt: null,
        endedAt: null,
        durationSeconds: 0,
        outcome: null,
        privateNotes: '',
        estimatedRatePerMinuteUsd: 0,
        heldAmountUsd: 0,
        actualCostUsd: 0,
        billedReconciled: true,
        recordingJson: asNullableJson(null),
        consentJson: asNullableJson(null),
        callbackRoutingReason: routingReason,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      },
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
  return store.withDbTransaction(async (tx) => {
    const resRow = await tx.reservation.findFirst({ where: { id: reservationId, workspaceId } });
    if (!resRow) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
    if (!UNRELEASED_RESERVATION_STATES.has(resRow.state)) return mapReservationRow(resRow);

    const prevState = resRow.state;
    const now = new Date();
    const updated = mapReservationRow(
      await tx.reservation.update({
        where: { id: resRow.id },
        data: {
          state: 'released',
          releasedAt: now,
          releaseReason: `manual_admin_release:${reason}`,
          updatedAt: now,
        },
      })
    );

    await createAuditLog(tx, {
      workspaceId,
      actor: adminUser,
      action: 'reservation.manual_release',
      resourceType: 'reservation',
      resourceId: updated.id,
      metadata: { previousState: prevState, reason, callerIdId: updated.callerIdId },
    });

    broadcastDomainEvent({
      event: 'CallerIDReleased',
      workspaceId,
      publicToWorkspace: true,
      payload: { reservationId: updated.id, callerIdId: updated.callerIdId, state: 'released' },
    });

    return updated;
  });
}

export async function runReservationExpiryJob(store: RinglyStore): Promise<number> {
  const now = new Date();
  const stale = await store.prisma.reservation.findMany({
    where: {
      state: 'reserved',
      expiresAt: { lte: now },
    },
    select: { id: true, workspaceId: true, callerIdId: true },
  });

  if (stale.length > 0) {
    await store.prisma.reservation.updateMany({
      where: {
        id: { in: stale.map((r) => r.id) },
        state: 'reserved',
      },
      data: {
        state: 'expired',
        releasedAt: now,
        releaseReason: 'ttl_expired',
        updatedAt: now,
      },
    });
    for (const r of stale) {
      broadcastDomainEvent({
        event: 'CallerIDReleased',
        workspaceId: r.workspaceId,
        publicToWorkspace: true,
        payload: { reservationId: r.id, callerIdId: r.callerIdId, state: 'expired' },
      });
    }
  }

  await store.prisma.jobRun.create({
    data: {
      id: `job_${crypto.randomUUID().slice(0, 8)}`,
      jobName: 'reservation_expiry',
      status: 'ok',
      processedCount: stale.length,
      detail: `Expired ${stale.length} stale reserved hold(s); left initiating/active/uncertain untouched.`,
      ranAt: now,
    },
  });

  return stale.length;
}

export class CallService {
  constructor(private readonly store: RinglyStore) {}

  async authorize(
    workspaceId: string,
    userId: string,
    input: { callerIdId: string; destination: string; contactId?: string | null }
  ) {
    const { result, encryptedCredentials, userName } = await authorizeAndReserveWithCredentials(this.store, {
      workspaceId,
      userId,
      callerIdId: input.callerIdId,
      destinationRaw: input.destination,
      contactId: input.contactId,
      reservationTtlSeconds: 60,
      deferBroadcast: true,
    });
    const adapter = getProviderAdapter(result.reservation.providerId);
    let credentials: Record<string, string> | null = null;
    if (encryptedCredentials) {
      try {
        credentials = JSON.parse(decryptSecret(encryptedCredentials)) as Record<string, string>;
      } catch {
        credentials = null;
      }
    }
    let browserToken: Awaited<ReturnType<typeof adapter.createBrowserToken>> | null = null;
    let browserTokenError: string | null = null;
    if (credentials) {
      try {
        browserToken = await adapter.createBrowserToken(userId, workspaceId, credentials);
      } catch (err) {
        browserTokenError = err instanceof Error ? err.message : 'Unable to issue WebRTC token.';
      }
    } else {
      browserTokenError = `Provider ${result.reservation.providerId} credentials are not configured.`;
    }

    if (browserTokenError) {
      const releasedAt = new Date();
      const updated = await this.store.prisma.reservation.update({
        where: { id: result.reservation.id },
        data: {
          state: 'released',
          releasedAt,
          releaseReason: 'BROWSER_TOKEN_ERROR',
          updatedAt: releasedAt,
        },
      });
      return {
        ...result,
        reservation: mapReservationRow(updated),
        browserToken: null,
        browserTokenError,
      };
    }

    broadcastDomainEvent({
      event: 'CallerIDReserved',
      workspaceId,
      publicToWorkspace: true,
      payload: {
        reservationId: result.reservation.id,
        callerIdId: result.reservation.callerIdId,
        state: 'reserved',
        reservedByName: userName,
        expiresAt: result.reservation.expiresAt,
      },
    });
    return { ...result, browserToken, browserTokenError: null };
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
    const callRow = await this.store.prisma.call.findFirst({
      where: { id: callId, workspaceId, deletedAt: null },
    });
    if (!callRow || (user.role !== 'ADMIN' && callRow.userId !== user.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Call not found.');
    }
    return mapCallRow(callRow);
  }

  async cancelReservation(workspaceId: string, user: User, reservationId: string) {
    return this.store.withDbTransaction(async (tx) => {
      const r = await tx.reservation.findFirst({ where: { id: reservationId, workspaceId } });
      if (!r) throw createAppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      if (r.userId !== user.id && user.role !== 'ADMIN') {
        throw createAppError(403, 'FORBIDDEN', 'Cannot cancel another user reservation.');
      }
      if (r.state !== 'reserved') {
        throw createAppError(
          409,
          'CANNOT_CANCEL_STATE',
          `Reservation in state "${r.state}" cannot be cancelled on timer/client cancel.`
        );
      }
      const now = new Date();
      const updated = mapReservationRow(
        await tx.reservation.update({
          where: { id: r.id },
          data: {
            state: 'released',
            releasedAt: now,
            releaseReason: 'user_cancelled_before_initiation',
            updatedAt: now,
          },
        })
      );
      broadcastDomainEvent({
        event: 'CallerIDReleased',
        workspaceId: updated.workspaceId,
        publicToWorkspace: true,
        payload: { reservationId: updated.id, callerIdId: updated.callerIdId, state: 'released' },
      });
      return updated;
    });
  }

  manualRelease(workspaceId: string, admin: User, reservationId: string, reason: string) {
    return manualReleaseReservation(this.store, workspaceId, admin, reservationId, reason);
  }
}
