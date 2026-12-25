import { getEmailMode } from '../../config/env.ts';
import { getWorkspaceCompanyProfile, type RinglyStore, toSafeUser } from '../../database/index.ts';
import {
  mapAuditLogRow,
  mapCallerIdRow,
  mapCallRow,
  mapCallScriptRow,
  mapCategoryRow,
  mapContactRow,
  mapFollowUpRow,
  mapInvitationRow,
  mapNotificationRow,
  mapProviderConnectionRow,
  mapRecordingPolicyRow,
  mapReminderRow,
  mapReservationRow,
  mapSuppressionEntryRow,
  mapTargetRow,
  mapUserRow,
  mapVoicemailRow,
  mapWorkspaceRow,
} from '../../database/mappers.ts';
import type { User } from '../../database/types.ts';
import { CAPABILITY_REGISTRY, getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { VERIFIED_RATE_TABLE } from '../../utils/phone.ts';
import { UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';

const UNRELEASED_STATES_ARRAY = [...UNRELEASED_RESERVATION_STATES] as Array<
  'reserved' | 'initiating' | 'active' | 'uncertain'
>;

export class BootstrapService {
  constructor(private readonly store: RinglyStore) {}

  async getBootstrap(workspaceId: string, user: User) {
    const prisma = this.store.prisma;
    const isAdmin = user.role === 'ADMIN';

    const [
      wsRow,
      activeReservationRows,
      callerIdRows,
      contactRows,
      categoryRows,
      scriptRows,
      suppressionRows,
      callRows,
      followUpRows,
      voicemailRows,
      notificationRows,
      targetRows,
      userRows,
      providerRows,
      recordingPolicyRows,
      auditLogRows,
      invitationRows,
      reminderRows,
    ] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId } }),
      prisma.reservation.findMany({
        where: { workspaceId, state: { in: UNRELEASED_STATES_ARRAY } },
      }),
      prisma.callerIdNumber.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.contact.findMany({
        where: { workspaceId, archived: false },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.category.findMany({
        where: { workspaceId, archived: false },
        orderBy: { name: 'asc' },
      }),
      // Strict per-user script independence
      prisma.callScript.findMany({
        where: { workspaceId, archived: false, ownerUserId: user.id },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.suppressionEntry.findMany({
        where: { workspaceId, active: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.call.findMany({
        where: { workspaceId, deletedAt: null, ...(isAdmin ? {} : { userId: user.id }) },
        orderBy: { startedAt: 'desc' },
        take: 200,
      }),
      prisma.followUp.findMany({
        where: { workspaceId, ...(isAdmin ? {} : { userId: user.id }) },
        orderBy: { dueAt: 'asc' },
      }),
      prisma.voicemail.findMany({
        where: { workspaceId, ...(isAdmin ? {} : { routedUserId: user.id }) },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.notification.findMany({
        where: { workspaceId, userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.target.findMany({
        where: isAdmin
          ? { workspaceId }
          : { workspaceId, OR: [{ scope: 'team' }, { userId: user.id }] },
      }),
      prisma.user.findMany({
        where: { workspaceId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      isAdmin
        ? prisma.providerConnection.findMany({
            where: { workspaceId },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
      prisma.recordingPolicy.findMany({
        where: { workspaceId },
        orderBy: { jurisdiction: 'asc' },
      }),
      isAdmin
        ? prisma.auditLog.findMany({
            where: { workspaceId },
            orderBy: { createdAt: 'desc' },
            take: 120,
          })
        : Promise.resolve([]),
      isAdmin
        ? prisma.invitation.findMany({
            where: { workspaceId },
            orderBy: { createdAt: 'desc' },
            take: 50,
          })
        : Promise.resolve([]),
      // Strictly owner-only reminders — NO Admin bypass
      prisma.reminder.findMany({
        where: { workspaceId, ownerUserId: user.id },
        orderBy: { dueAt: 'asc' },
      }),
    ]);

    if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const ws = mapWorkspaceRow(wsRow);
    const activeReservations = activeReservationRows.map(mapReservationRow);
    const userById = new Map(userRows.map((u) => [u.id, u]));

    // Global phone number availability for all workspace users (no individual assignments).
    const callerIds = callerIdRows.map((row) => {
      const c = mapCallerIdRow(row);
      const activeRes = activeReservations.find((r) => r.callerIdId === c.id);
      const ownerUser = activeRes ? userById.get(activeRes.userId) : undefined;
      return {
        ...c,
        availability: activeRes
          ? 'BUSY'
          : c.status === 'active' && c.approvedForOutbound
          ? 'AVAILABLE'
          : 'UNAVAILABLE',
        activeReservation: activeRes
          ? {
              id: activeRes.id,
              state: activeRes.state,
              reservedByName: ownerUser?.name ?? 'Team member',
              reservedBySelf: activeRes.userId === user.id,
              expiresAt: activeRes.expiresAt,
            }
          : null,
      };
    });

    const users = userRows.map((row) => {
      const u = mapUserRow(row);
      return isAdmin
        ? toSafeUser(u)
        : { id: u.id, name: u.name, role: u.role, status: u.status, jobTitle: u.jobTitle };
    });

    const providers = isAdmin
      ? providerRows.map((row) => {
          const { encryptedCredentials, ...safe } = mapProviderConnectionRow(row);
          const adapter = getProviderAdapter(safe.providerId);
          return {
            ...safe,
            mode: 'live' as const,
            answerUrlPath: safe.answerUrlPath || `${safe.webhookUrlPath}/answer`,
            hasCredentials: Boolean(encryptedCredentials),
            requiredCredentialFields: adapter.requiredCredentialFields,
          };
        })
      : [];

    const reservations = isAdmin
      ? activeReservations
      : activeReservations.filter((r) => r.userId === user.id);

    const company = getWorkspaceCompanyProfile(ws);

    return {
      user: toSafeUser(user),
      workspace: ws,
      company,
      users,
      callerIds,
      contacts: contactRows.map(mapContactRow),
      categories: categoryRows.map(mapCategoryRow),
      scripts: scriptRows.map(mapCallScriptRow),
      suppression: suppressionRows.map(mapSuppressionEntryRow),
      calls: callRows.map(mapCallRow),
      followUps: followUpRows.map(mapFollowUpRow),
      reminders: reminderRows.map(mapReminderRow),
      voicemails: voicemailRows.map(mapVoicemailRow),
      notifications: notificationRows.map(mapNotificationRow),
      targets: targetRows.map(mapTargetRow),
      providers,
      capabilities: CAPABILITY_REGISTRY,
      rates: VERIFIED_RATE_TABLE,
      recordingPolicies: recordingPolicyRows.map(mapRecordingPolicyRow),
      reservations,
      auditLogs: auditLogRows.map(mapAuditLogRow),
      invitations: invitationRows.map(mapInvitationRow),
      email: getEmailMode(),
    };
  }
}
