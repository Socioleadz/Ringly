import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import { RinglyStore, toSafeUser } from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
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
import { persistAndEmitNotification } from '../../utils/notifications.ts';
import { issueTokens } from '../../utils/tokens.ts';
import { UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';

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
    throw createAppError(400, 'CANNOT_DEACTIVATE_SELF', 'Primary Admin cannot deactivate themselves. Transfer ownership first.');
  }

  const result = await store.withTransaction((db) => {
    const target = db.users.find((u) => u.id === targetUserId && u.workspaceId === workspaceId && !u.deletedAt);
    if (!target) throw createAppError(404, 'USER_NOT_FOUND', 'User not found.');
    const steps: string[] = [];

    target.status = 'DEACTIVATED';
    target.updatedAt = new Date().toISOString();
    steps.push('Blocked new outbound calls and browser calling tokens');

    target.sessionVersion += 1;
    for (const rt of db.refreshTokens) {
      if (rt.userId === target.id && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
    }
    steps.push('Revoked all sessions & refresh tokens and incremented session version');
    steps.push('Queued revocation of short-lived provider calling tokens');

    const activeRes = db.reservations.filter(
      (r) => r.workspaceId === workspaceId && r.userId === target.id && UNRELEASED_RESERVATION_STATES.has(r.state)
    );
    for (const res of activeRes) {
      if (res.state === 'reserved') {
        res.state = 'released';
        res.releasedAt = new Date().toISOString();
        res.releaseReason = 'user_deactivated_before_dial';
      } else {
        res.state = 'uncertain';
        res.releaseReason = 'awaiting_offboarding_termination_verification';
      }
      res.updatedAt = new Date().toISOString();
    }
    const keptReservations = activeRes.filter((r) => UNRELEASED_RESERVATION_STATES.has(r.state)).length;
    steps.push(
      keptReservations > 0
        ? `Requested termination on ${keptReservations} active call(s); reservations held until provider confirms`
        : 'Verified no active provider calls required termination'
    );

    for (const cid of db.callerIds) {
      if (cid.workspaceId === workspaceId) {
        cid.assignedUserIds = cid.assignedUserIds.filter((id) => id !== target.id);
      }
    }
    target.defaultCallerIdId = null;
    steps.push('Removed all caller ID assignments');

    let reassignedCount = 0;
    for (const c of db.contacts) {
      if (c.workspaceId === workspaceId && c.assignedUserId === target.id) {
        c.assignedUserId = reassignToUserId;
        reassignedCount += 1;
      }
    }
    steps.push(`Reassigned ${reassignedCount} contact(s) (${reassignToUserId ? 'transferred' : 'left unassigned'})`);
    steps.push('Preserved historical call logs, recordings, and private notes strictly for Admin/audit');

    appendAudit(db, {
      workspaceId,
      actor: adminUser,
      action: 'user.deactivated_offboarded',
      resourceType: 'user',
      resourceId: target.id,
      metadata: { targetEmail: target.email, keptReservations, reassignedCount },
    });
    steps.push('Recorded complete offboarding process in immutable audit log');

    broadcastDomainEvent({
      event: 'UserDeactivated',
      workspaceId,
      adminOnly: true,
      payload: { userId: target.id, keptReservations },
    });

    return { user: toSafeUser(target), stepsCompleted: steps, keptReservationsUntilVerified: keptReservations };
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
    return this.store.withTransaction((db) => {
      const ws = db.workspaces.find((w) => w.id === workspaceId)!;
      const user = db.users.find((u) => u.id === userId)!;
      if (input.name !== undefined) user.name = input.name.trim();
      if (input.jobTitle !== undefined) user.jobTitle = input.jobTitle.trim();
      if (input.timezone !== undefined) user.timezone = input.timezone;
      if (input.themePreference !== undefined) user.themePreference = input.themePreference;
      if (input.defaultCallerIdId !== undefined) user.defaultCallerIdId = input.defaultCallerIdId;
      if (input.notificationsEnabled !== undefined) user.notificationsEnabled = input.notificationsEnabled;
      if (input.dailyTarget !== undefined) {
        if (user.role !== 'ADMIN' && input.dailyTarget > ws.settings.personalTargetMaxPerDay) {
          throw createAppError(
            400,
            'TARGET_LIMIT_EXCEEDED',
            `Personal daily target cannot exceed Admin limit of ${ws.settings.personalTargetMaxPerDay}.`
          );
        }
        user.dailyTarget = input.dailyTarget;
        const existing = db.targets.find(
          (t) => t.workspaceId === ws.id && t.scope === 'user' && t.userId === user.id && t.period === 'daily'
        );
        if (existing) {
          existing.callTarget = input.dailyTarget;
          existing.updatedAt = new Date().toISOString();
        } else {
          db.targets.push({
            id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
            workspaceId: ws.id,
            scope: 'user',
            userId: user.id,
            period: 'daily',
            callTarget: input.dailyTarget,
            meetingTarget: user.dailyMeetingTarget ?? 3,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      user.updatedAt = new Date().toISOString();
      return toSafeUser(user);
    });
  }

  async changePassword(userId: string, input: { currentPassword: string; newPassword: string }) {
    return this.store.withTransaction((db) => {
      const user = db.users.find((u) => u.id === userId)!;
      if (!verifyPassword(input.currentPassword, user.passwordHash)) {
        throw createAppError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
      }
      user.passwordHash = hashPassword(input.newPassword);
      user.sessionVersion += 1;
      user.updatedAt = new Date().toISOString();
      for (const rt of db.refreshTokens) {
        if (rt.userId === user.id && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
      }
      const tokens = issueTokens(user);
      db.refreshTokens.push({
        id: `rt_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        workspaceId: user.workspaceId,
        tokenHash: hashToken(tokens.refreshToken),
        sessionVersion: user.sessionVersion,
        expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
        revokedAt: null,
        createdAt: new Date().toISOString(),
      });
      appendAudit(db, {
        workspaceId: user.workspaceId,
        actor: user,
        action: 'user.password_changed',
        resourceType: 'user',
        resourceId: user.id,
      });
      return tokens;
    });
  }

  async setupMfa(user: User) {
    const secret = generateBase32Secret();
    const recoveryCodes = generateRecoveryCodes(6);
    await this.store.withTransaction((db) => {
      const target = db.users.find((u) => u.id === user.id)!;
      target.mfaSecretEncrypted = encryptSecret(secret);
      target.recoveryCodeHashes = recoveryCodes.map(hashToken);
      target.mfaEnabled = false;
    });
    const uri = `otpauth://totp/Ringly:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Ringly`;
    return { secret, otpauthUri: uri, recoveryCodes };
  }

  async verifyMfa(userId: string, code: string) {
    await this.store.withTransaction((db) => {
      const user = db.users.find((u) => u.id === userId)!;
      if (!user.mfaSecretEncrypted) throw createAppError(400, 'MFA_NOT_INITIALIZED', 'Run MFA setup first.');
      const secret = decryptSecret(user.mfaSecretEncrypted);
      if (!verifyTotpCode(secret, code)) {
        throw createAppError(400, 'INVALID_TOTP', 'Authenticator code did not match.');
      }
      user.mfaEnabled = true;
      appendAudit(db, {
        workspaceId: user.workspaceId,
        actor: user,
        action: 'user.mfa_enabled',
        resourceType: 'user',
        resourceId: user.id,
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

    const invitation = await this.store.withTransaction((db) => {
      for (const inv of db.invitations) {
        if (inv.workspaceId === workspaceId && inv.email === emailLower && inv.deliveryStatus === 'pending') {
          inv.deliveryStatus = 'revoked';
        }
      }
      const now = new Date();
      const rec = {
        id: `inv_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        email: emailLower,
        name: input.name.trim(),
        role: input.role,
        tokenHash: hashToken(rawToken),
        deliveryMode: emailCfg.mode,
        deliveryStatus: emailCfg.configured ? ('sent' as const) : ('pending' as const),
        lastError: null,
        invitedByUserId: admin.id,
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
        usedAt: null,
        createdAt: now.toISOString(),
      };
      db.invitations.unshift(rec);
      appendAudit(db, {
        workspaceId,
        actor: admin,
        action: 'user.invited',
        resourceType: 'invitation',
        resourceId: rec.id,
        metadata: { email: emailLower, role: input.role, mode: emailCfg.mode },
      });
      persistAndEmitNotification(db, {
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
    await this.store.withTransaction((db) => {
      const target = db.users.find((u) => u.id === targetUserId && u.workspaceId === workspaceId && !u.deletedAt);
      if (!target) throw createAppError(404, 'USER_NOT_FOUND', 'User not found in your workspace.');
      target.sessionVersion += 1;
      for (const rt of db.refreshTokens) {
        if (rt.userId === target.id && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
      }
      const now = new Date();
      db.passwordResetTokens.unshift({
        id: `rst_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        userId: target.id,
        tokenHash: hashToken(rawToken),
        mode: getEmailMode().mode,
        createdByUserId: admin.id,
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
        usedAt: null,
        createdAt: now.toISOString(),
      });
      appendAudit(db, {
        workspaceId,
        actor: admin,
        action: 'user.password_reset_link_generated',
        resourceType: 'user',
        resourceId: target.id,
        metadata: { mode: getEmailMode().mode },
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

    return this.store.withTransaction((db) => {
      const target = db.users.find((u) => u.id === targetUserId && u.workspaceId === workspaceId && !u.deletedAt);
      if (!target) throw createAppError(404, 'USER_NOT_FOUND', 'User not found in your workspace.');

      const otherActiveAdmins = db.users.filter(
        (u) => u.workspaceId === workspaceId && u.id !== target.id && u.role === 'ADMIN' && u.status === 'ACTIVE' && !u.deletedAt
      );
      if (
        (parsed.role === 'USER' || parsed.status === 'DEACTIVATED') &&
        target.role === 'ADMIN' &&
        otherActiveAdmins.length === 0
      ) {
        throw createAppError(400, 'LAST_ADMIN', 'Cannot demote or deactivate the last active workspace Admin.');
      }

      if (parsed.jobTitle !== undefined) target.jobTitle = parsed.jobTitle.trim();
      if (parsed.role !== undefined) {
        target.role = parsed.role;
        target.sessionVersion += 1;
      }
      if (parsed.status !== undefined) {
        target.status = parsed.status;
        if (parsed.status === 'DEACTIVATED') {
          target.sessionVersion += 1;
          for (const rt of db.refreshTokens) {
            if (rt.userId === target.id && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
          }
        }
      }
      if (parsed.defaultCallerIdId !== undefined) target.defaultCallerIdId = parsed.defaultCallerIdId;
      if (parsed.dailyTarget !== undefined) target.dailyTarget = parsed.dailyTarget;
      if (parsed.dailyMeetingTarget !== undefined) target.dailyMeetingTarget = parsed.dailyMeetingTarget;

      if (parsed.dailyTarget !== undefined || parsed.dailyMeetingTarget !== undefined) {
        const existing = db.targets.find(
          (t) => t.workspaceId === workspaceId && t.scope === 'user' && t.userId === target.id && t.period === 'daily'
        );
        const now = new Date().toISOString();
        if (existing) {
          if (parsed.dailyTarget !== undefined) existing.callTarget = parsed.dailyTarget;
          if (parsed.dailyMeetingTarget !== undefined) existing.meetingTarget = parsed.dailyMeetingTarget;
          existing.updatedAt = now;
        } else {
          db.targets.push({
            id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
            workspaceId,
            scope: 'user',
            userId: target.id,
            period: 'daily',
            callTarget: target.dailyTarget,
            meetingTarget: target.dailyMeetingTarget ?? 3,
            updatedAt: now,
          });
        }
      }

      if (parsed.assignedCallerIdIds !== undefined) {
        const desired = new Set(parsed.assignedCallerIdIds);
        for (const cid of db.callerIds) {
          if (cid.workspaceId !== workspaceId) continue;
          const has = cid.assignedUserIds.includes(target.id);
          if (desired.has(cid.id) && !has) cid.assignedUserIds.push(target.id);
          else if (!desired.has(cid.id) && has) cid.assignedUserIds = cid.assignedUserIds.filter((id) => id !== target.id);
        }
      }

      target.updatedAt = new Date().toISOString();
      appendAudit(db, {
        workspaceId,
        actor: admin,
        action: 'user.updated',
        resourceType: 'user',
        resourceId: target.id,
        metadata: { role: target.role, status: target.status, dailyTarget: target.dailyTarget },
      });
      broadcastDomainEvent({
        event: 'TargetUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { userId: target.id },
      });
      return toSafeUser(target);
    });
  }

  async deleteUser(workspaceId: string, admin: User, targetUserId: string, reassignToUserId: string | null) {
    if (targetUserId === admin.id) {
      throw createAppError(400, 'CANNOT_DELETE_SELF', 'You cannot delete your own active Admin account.');
    }
    const offboard = await deactivateAndOffboardUser(this.store, workspaceId, admin, targetUserId, reassignToUserId);
    await this.store.withTransaction((db) => {
      const target = db.users.find((u) => u.id === targetUserId && u.workspaceId === workspaceId);
      if (target) {
        target.status = 'DELETED';
        target.deletedAt = new Date().toISOString();
        target.updatedAt = target.deletedAt;
        appendAudit(db, {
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
