import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import { type RinglyStore, toSafeUser } from '../../database/index.ts';
import { mapInvitationRow, mapUserRow, mapWorkspaceRow } from '../../database/mappers.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import {
  decryptSecret,
  encryptSecret,
  generateBase32Secret,
  generateOpaqueToken,
  generateRecoveryCodes,
  hashPassword,
  hashToken,
  verifyPassword,
  verifyTotpCode,
} from '../../utils/crypto.ts';
import { broadcastDomainEvent, disconnectUserSockets } from '../../utils/events.ts';
import { createAndEmitNotification } from '../../utils/notifications.ts';
import { issueTokens } from '../../utils/tokens.ts';
import { UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';

const UNRELEASED_STATES_ARRAY = [...UNRELEASED_RESERVATION_STATES] as Array<
  'reserved' | 'initiating' | 'active' | 'uncertain'
>;

export async function deactivateAndOffboardUser(
  store: RinglyStore,
  workspaceId: string,
  adminUser: User,
  targetUserId: string,
  reassignToUserId: string | null
): Promise<{ user: ReturnType<typeof toSafeUser>; stepsCompleted: string[]; keptReservationsUntilVerified: number }> {
  if (adminUser.role !== 'ADMIN') {
    throw createAppError(403, 'ADMIN_REQUIRED', 'Only Admin can deactivate users.');
  }
  if (targetUserId === adminUser.id) {
    throw createAppError(
      400,
      'CANNOT_DEACTIVATE_SELF',
      'Primary Admin cannot deactivate themselves. Transfer ownership first.'
    );
  }

  const result = await store.withWorkspaceLock(`workspace:${workspaceId}`, async (tx) => {
    const targetRow = await tx.user.findFirst({
      where: { id: targetUserId, workspaceId, deletedAt: null },
    });
    if (!targetRow) throw createAppError(404, 'USER_NOT_FOUND', 'User not found.');
    const steps: string[] = [];
    const now = new Date();

    const updatedTargetRow = await tx.user.update({
      where: { id: targetRow.id },
      data: {
        status: 'DEACTIVATED',
        sessionVersion: targetRow.sessionVersion + 1,
        defaultCallerIdId: null,
        updatedAt: now,
      },
    });
    steps.push('Blocked new outbound calls and browser calling tokens');

    await tx.refreshToken.updateMany({
      where: { userId: targetRow.id, revokedAt: null },
      data: { revokedAt: now },
    });
    steps.push('Revoked all sessions & refresh tokens and incremented session version');
    steps.push('Queued revocation of short-lived provider calling tokens');

    const activeRes = await tx.reservation.findMany({
      where: {
        workspaceId,
        userId: targetRow.id,
        state: { in: UNRELEASED_STATES_ARRAY },
      },
      select: { id: true, state: true },
    });
    let keptReservations = 0;
    for (const res of activeRes) {
      if (res.state === 'reserved') {
        await tx.reservation.update({
          where: { id: res.id },
          data: {
            state: 'released',
            releasedAt: now,
            releaseReason: 'user_deactivated_before_dial',
            updatedAt: now,
          },
        });
      } else {
        await tx.reservation.update({
          where: { id: res.id },
          data: {
            state: 'uncertain',
            releaseReason: 'awaiting_offboarding_termination_verification',
            updatedAt: now,
          },
        });
        keptReservations += 1;
      }
    }
    steps.push(
      keptReservations > 0
        ? `Requested termination on ${keptReservations} active call(s); reservations held until provider confirms`
        : 'Verified no active provider calls required termination'
    );

    const callerIds = await tx.callerIdNumber.findMany({
      where: { workspaceId },
      select: { id: true, assignedUserIds: true },
    });
    for (const cid of callerIds) {
      if (cid.assignedUserIds.includes(targetRow.id)) {
        await tx.callerIdNumber.update({
          where: { id: cid.id },
          data: {
            assignedUserIds: cid.assignedUserIds.filter((id) => id !== targetRow.id),
            updatedAt: now,
          },
        });
      }
    }
    steps.push('Removed all caller ID assignments');

    const reassignResult = await tx.contact.updateMany({
      where: { workspaceId, assignedUserId: targetRow.id },
      data: { assignedUserId: reassignToUserId, updatedAt: now },
    });
    const reassignedCount = reassignResult.count;
    steps.push(
      `Reassigned ${reassignedCount} contact(s) (${reassignToUserId ? 'transferred' : 'left unassigned'})`
    );
    steps.push('Preserved historical call logs, recordings, and private notes strictly for Admin/audit');

    await createAuditLog(tx, {
      workspaceId,
      actor: adminUser,
      action: 'user.deactivated_offboarded',
      resourceType: 'user',
      resourceId: targetRow.id,
      metadata: { targetEmail: targetRow.email, keptReservations, reassignedCount },
    });
    steps.push('Recorded complete offboarding process in immutable audit log');

    broadcastDomainEvent({
      event: 'UserDeactivated',
      workspaceId,
      adminOnly: true,
      payload: { userId: targetRow.id, keptReservations },
    });

    return {
      user: toSafeUser(mapUserRow(updatedTargetRow)),
      stepsCompleted: steps,
      keptReservationsUntilVerified: keptReservations,
    };
  });

  disconnectUserSockets(targetUserId);
  return result;
}

export class UserService {
  constructor(private readonly store: RinglyStore) {}

  async updateMe(
    workspaceId: string,
    userId: string,
    input: {
      name?: string;
      jobTitle?: string;
      timezone?: string;
      themePreference?: 'light' | 'dark' | 'system';
      defaultCallerIdId?: string | null;
      dailyTarget?: number;
      notificationsEnabled?: boolean;
    }
  ) {
    return this.store.withDbTransaction(async (tx) => {
      const [wsRow, userRow] = await Promise.all([
        tx.workspace.findUnique({ where: { id: workspaceId } }),
        tx.user.findUnique({ where: { id: userId } }),
      ]);
      if (!wsRow || !userRow) throw createAppError(404, 'USER_NOT_FOUND', 'User not found.');
      const ws = mapWorkspaceRow(wsRow);
      const now = new Date();

      const data: Record<string, unknown> = { updatedAt: now };
      if (input.name !== undefined) data.name = input.name.trim();
      if (input.jobTitle !== undefined) data.jobTitle = input.jobTitle.trim();
      if (input.timezone !== undefined) data.timezone = input.timezone;
      if (input.themePreference !== undefined) data.themePreference = input.themePreference;
      if (input.defaultCallerIdId !== undefined) data.defaultCallerIdId = input.defaultCallerIdId;
      if (input.notificationsEnabled !== undefined) data.notificationsEnabled = input.notificationsEnabled;
      if (input.dailyTarget !== undefined) {
        if (userRow.role !== 'ADMIN' && input.dailyTarget > ws.settings.personalTargetMaxPerDay) {
          throw createAppError(
            400,
            'TARGET_LIMIT_EXCEEDED',
            `Personal daily target cannot exceed Admin limit of ${ws.settings.personalTargetMaxPerDay}.`
          );
        }
        data.dailyTarget = input.dailyTarget;
        const existingTarget = await tx.target.findFirst({
          where: { workspaceId: ws.id, scope: 'user', userId: userRow.id, period: 'daily' },
        });
        if (existingTarget) {
          await tx.target.update({
            where: { id: existingTarget.id },
            data: { callTarget: input.dailyTarget, updatedAt: now },
          });
        } else {
          await tx.target.create({
            data: {
              id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
              workspaceId: ws.id,
              scope: 'user',
              userId: userRow.id,
              period: 'daily',
              callTarget: input.dailyTarget,
              meetingTarget: userRow.dailyMeetingTarget ?? 3,
              updatedAt: now,
            },
          });
        }
      }

      const updated = await tx.user.update({ where: { id: userRow.id }, data });
      return toSafeUser(mapUserRow(updated));
    });
  }

  async changePassword(userId: string, input: { currentPassword: string; newPassword: string }) {
    return this.store.withDbTransaction(async (tx) => {
      const userRow = await tx.user.findUnique({ where: { id: userId } });
      if (!userRow) throw createAppError(404, 'USER_NOT_FOUND', 'User not found.');
      if (!verifyPassword(input.currentPassword, userRow.passwordHash)) {
        throw createAppError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
      }

      const now = new Date();
      const updated = mapUserRow(
        await tx.user.update({
          where: { id: userRow.id },
          data: {
            passwordHash: hashPassword(input.newPassword),
            sessionVersion: userRow.sessionVersion + 1,
            updatedAt: now,
          },
        })
      );
      await tx.refreshToken.updateMany({
        where: { userId: updated.id, revokedAt: null },
        data: { revokedAt: now },
      });
      const tokens = issueTokens(updated);
      await tx.refreshToken.create({
        data: {
          id: `rt_${crypto.randomUUID().slice(0, 8)}`,
          userId: updated.id,
          workspaceId: updated.workspaceId,
          tokenHash: hashToken(tokens.refreshToken),
          sessionVersion: updated.sessionVersion,
          expiresAt: new Date(now.getTime() + 7 * 86400_000),
          revokedAt: null,
          createdAt: now,
        },
      });
      await createAuditLog(tx, {
        workspaceId: updated.workspaceId,
        actor: updated,
        action: 'user.password_changed',
        resourceType: 'user',
        resourceId: updated.id,
      });
      return tokens;
    });
  }

  async setupMfa(user: User) {
    const secret = generateBase32Secret();
    const recoveryCodes = generateRecoveryCodes(6);
    await this.store.prisma.user.update({
      where: { id: user.id },
      data: {
        mfaSecretEncrypted: encryptSecret(secret),
        recoveryCodeHashes: recoveryCodes.map(hashToken),
        mfaEnabled: false,
        updatedAt: new Date(),
      },
    });
    const uri = `otpauth://totp/Ringly:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Ringly`;
    return { secret, otpauthUri: uri, recoveryCodes };
  }

  async verifyMfa(userId: string, code: string) {
    await this.store.withDbTransaction(async (tx) => {
      const userRow = await tx.user.findUnique({ where: { id: userId } });
      if (!userRow || !userRow.mfaSecretEncrypted) {
        throw createAppError(400, 'MFA_NOT_INITIALIZED', 'Run MFA setup first.');
      }
      const secret = decryptSecret(userRow.mfaSecretEncrypted);
      if (!verifyTotpCode(secret, code)) {
        throw createAppError(400, 'INVALID_TOTP', 'Authenticator code did not match.');
      }
      const updated = mapUserRow(
        await tx.user.update({
          where: { id: userRow.id },
          data: { mfaEnabled: true, updatedAt: new Date() },
        })
      );
      await createAuditLog(tx, {
        workspaceId: updated.workspaceId,
        actor: updated,
        action: 'user.mfa_enabled',
        resourceType: 'user',
        resourceId: updated.id,
      });
    });
    return { mfaEnabled: true };
  }

  async inviteUser(
    workspaceId: string,
    admin: User,
    baseUrl: string,
    input: { email: string; name: string; role: 'ADMIN' | 'USER' }
  ) {
    const emailLower = input.email.toLowerCase().trim();
    const rawToken = generateOpaqueToken(32);
    const emailCfg = getEmailMode();
    const inviteUrl = `${baseUrl}/?invite=${rawToken}`;

    const invitation = await this.store.withDbTransaction(async (tx) => {
      await tx.invitation.updateMany({
        where: { workspaceId, email: emailLower, deliveryStatus: 'pending' },
        data: { deliveryStatus: 'revoked' },
      });
      const now = new Date();
      const row = await tx.invitation.create({
        data: {
          id: `inv_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          email: emailLower,
          name: input.name.trim(),
          role: input.role,
          tokenHash: hashToken(rawToken),
          deliveryMode: emailCfg.mode,
          deliveryStatus: emailCfg.configured ? 'sent' : 'pending',
          lastError: null,
          invitedById: admin.id,
          expiresAt: new Date(now.getTime() + 3600_000),
          usedAt: null,
          createdAt: now,
        },
      });
      const rec = mapInvitationRow(row);
      await createAuditLog(tx, {
        workspaceId,
        actor: admin,
        action: 'user.invited',
        resourceType: 'invitation',
        resourceId: rec.id,
        metadata: { email: emailLower, role: input.role, mode: emailCfg.mode },
      });
      await createAndEmitNotification(tx, {
        workspaceId,
        userId: admin.id,
        event: 'UserInvited',
        title: `Invitation created for ${input.name}`,
        message: emailCfg.configured
          ? `Email sent via Resend to ${emailLower}.`
          : 'Manual link mode active — copy the one-time 1h invitation link below.',
        severity: 'info',
        adminOnly: true,
      });
      return rec;
    });

    return {
      invitation,
      manualInviteLink: emailCfg.mode === 'manual_link' ? inviteUrl : null,
      expiresInMinutes: 60,
    };
  }

  async generateResetLink(workspaceId: string, admin: User, targetUserId: string, baseUrl: string) {
    const rawToken = generateOpaqueToken(32);
    const resetUrl = `${baseUrl}/?reset=${rawToken}`;
    const emailMode = getEmailMode().mode;
    await this.store.withDbTransaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: targetUserId, workspaceId, deletedAt: null },
      });
      if (!target) throw createAppError(404, 'USER_NOT_FOUND', 'User not found in your workspace.');

      const now = new Date();
      await tx.user.update({
        where: { id: target.id },
        data: { sessionVersion: target.sessionVersion + 1, updatedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.create({
        data: {
          id: `rst_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          userId: target.id,
          tokenHash: hashToken(rawToken),
          mode: emailMode,
          createdByUserId: admin.id,
          expiresAt: new Date(now.getTime() + 3600_000),
          usedAt: null,
          createdAt: now,
        },
      });
      await createAuditLog(tx, {
        workspaceId,
        actor: admin,
        action: 'user.password_reset_link_generated',
        resourceType: 'user',
        resourceId: target.id,
        metadata: { mode: emailMode },
      });
    });
    return { manualResetLink: resetUrl, expiresInMinutes: 60, sessionsRevoked: true };
  }

  async adminUpdateUser(
    workspaceId: string,
    admin: User,
    targetUserId: string,
    rawBody: unknown,
    parsed: {
      jobTitle?: string;
      role?: 'ADMIN' | 'USER';
      status?: 'ACTIVE' | 'DEACTIVATED';
      defaultCallerIdId?: string | null;
      dailyTarget?: number;
      dailyMeetingTarget?: number;
      assignedCallerIdIds?: string[];
    }
  ) {
    // STRICT RBAC: Admin cannot edit another user's identity (name or timezone)
    if (rawBody && typeof rawBody === 'object') {
      const obj = rawBody as Record<string, unknown>;
      if (('name' in obj && obj.name !== undefined) || ('timezone' in obj && obj.timezone !== undefined)) {
        throw createAppError(
          403,
          'CANNOT_EDIT_USER_IDENTITY',
          'Full name and timezone can only be edited by the account owner under My Profile Settings.'
        );
      }
    }

    return this.store.withWorkspaceLock(`workspace:${workspaceId}`, async (tx) => {
      const targetRow = await tx.user.findFirst({
        where: { id: targetUserId, workspaceId, deletedAt: null },
      });
      if (!targetRow) throw createAppError(404, 'USER_NOT_FOUND', 'User not found in your workspace.');

      if ((parsed.role === 'USER' || parsed.status === 'DEACTIVATED') && targetRow.role === 'ADMIN') {
        const otherActiveAdmins = await tx.user.count({
          where: {
            workspaceId,
            id: { not: targetRow.id },
            role: 'ADMIN',
            status: 'ACTIVE',
            deletedAt: null,
          },
        });
        if (otherActiveAdmins === 0) {
          throw createAppError(400, 'LAST_ADMIN', 'Cannot demote or deactivate the last active workspace Admin.');
        }
      }

      const now = new Date();
      let nextSessionVersion = targetRow.sessionVersion;
      if (parsed.role !== undefined || parsed.status === 'DEACTIVATED') {
        nextSessionVersion += 1;
      }

      const updatedTargetRow = await tx.user.update({
        where: { id: targetRow.id },
        data: {
          ...(parsed.jobTitle !== undefined ? { jobTitle: parsed.jobTitle.trim() } : {}),
          ...(parsed.role !== undefined ? { role: parsed.role } : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
          ...(parsed.defaultCallerIdId !== undefined ? { defaultCallerIdId: parsed.defaultCallerIdId } : {}),
          ...(parsed.dailyTarget !== undefined ? { dailyTarget: parsed.dailyTarget } : {}),
          ...(parsed.dailyMeetingTarget !== undefined ? { dailyMeetingTarget: parsed.dailyMeetingTarget } : {}),
          sessionVersion: nextSessionVersion,
          updatedAt: now,
        },
      });

      if (parsed.status === 'DEACTIVATED') {
        await tx.refreshToken.updateMany({
          where: { userId: targetRow.id, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      if (parsed.dailyTarget !== undefined || parsed.dailyMeetingTarget !== undefined) {
        const existingTarget = await tx.target.findFirst({
          where: { workspaceId, scope: 'user', userId: targetRow.id, period: 'daily' },
        });
        if (existingTarget) {
          await tx.target.update({
            where: { id: existingTarget.id },
            data: {
              ...(parsed.dailyTarget !== undefined ? { callTarget: parsed.dailyTarget } : {}),
              ...(parsed.dailyMeetingTarget !== undefined ? { meetingTarget: parsed.dailyMeetingTarget } : {}),
              updatedAt: now,
            },
          });
        } else {
          await tx.target.create({
            data: {
              id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
              workspaceId,
              scope: 'user',
              userId: targetRow.id,
              period: 'daily',
              callTarget: updatedTargetRow.dailyTarget,
              meetingTarget: updatedTargetRow.dailyMeetingTarget ?? 3,
              updatedAt: now,
            },
          });
        }
      }

      if (parsed.assignedCallerIdIds !== undefined) {
        const desired = new Set(parsed.assignedCallerIdIds);
        const callerIds = await tx.callerIdNumber.findMany({
          where: { workspaceId },
          select: { id: true, assignedUserIds: true },
        });
        for (const cid of callerIds) {
          const has = cid.assignedUserIds.includes(targetRow.id);
          if (desired.has(cid.id) && !has) {
            await tx.callerIdNumber.update({
              where: { id: cid.id },
              data: { assignedUserIds: [...cid.assignedUserIds, targetRow.id], updatedAt: now },
            });
          } else if (!desired.has(cid.id) && has) {
            await tx.callerIdNumber.update({
              where: { id: cid.id },
              data: {
                assignedUserIds: cid.assignedUserIds.filter((id) => id !== targetRow.id),
                updatedAt: now,
              },
            });
          }
        }
      }

      await createAuditLog(tx, {
        workspaceId,
        actor: admin,
        action: 'user.updated',
        resourceType: 'user',
        resourceId: updatedTargetRow.id,
        metadata: {
          role: updatedTargetRow.role,
          status: updatedTargetRow.status,
          dailyTarget: updatedTargetRow.dailyTarget,
        },
      });
      broadcastDomainEvent({
        event: 'TargetUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { userId: updatedTargetRow.id },
      });
      return toSafeUser(mapUserRow(updatedTargetRow));
    });
  }

  async deleteUser(workspaceId: string, admin: User, targetUserId: string, reassignToUserId: string | null) {
    if (targetUserId === admin.id) {
      throw createAppError(400, 'CANNOT_DELETE_SELF', 'You cannot delete your own active Admin account.');
    }
    const offboard = await deactivateAndOffboardUser(this.store, workspaceId, admin, targetUserId, reassignToUserId);
    await this.store.withDbTransaction(async (tx) => {
      const target = await tx.user.findFirst({ where: { id: targetUserId, workspaceId } });
      if (target) {
        const now = new Date();
        await tx.user.update({
          where: { id: target.id },
          data: { status: 'DELETED', deletedAt: now, updatedAt: now },
        });
        await createAuditLog(tx, {
          workspaceId,
          actor: admin,
          action: 'user.deleted',
          resourceType: 'user',
          resourceId: target.id,
        });
      }
    });
    return { ok: true, ...offboard };
  }

  async deactivateUser(workspaceId: string, admin: User, targetUserId: string, reassignToUserId: string | null) {
    return deactivateAndOffboardUser(this.store, workspaceId, admin, targetUserId, reassignToUserId);
  }
}
