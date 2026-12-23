import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import {
  createDefaultProviderConnections,
  createDefaultRecordingPolicies,
  defaultCompanyProfile,
  defaultWorkspaceSettings,
  RinglyStore,
  toSafeUser,
} from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { decryptSecret, hashPassword, hashToken, verifyPassword, verifyTotpCode } from '../../utils/crypto.ts';
import { issueTokens } from '../../utils/tokens.ts';

export class AuthService {
  constructor(private readonly store: RinglyStore) {}

  async register(input: {
    workspaceName: string;
    workspaceType: 'INDIVIDUAL' | 'COMPANY';
    name: string;
    email: string;
    password: string;
    timezone?: string;
  }) {
    const emailLower = input.email.toLowerCase().trim();
    const out = await this.store.withTransaction((db) => {
      if (db.workspaces.length > 0) {
        throw createAppError(
          409,
          'SINGLE_COMPANY_ONLY',
          'This installation is configured for one company only. Ask your administrator for an invitation link to join.'
        );
      }
      if (db.users.some((u) => u.email === emailLower && !u.deletedAt)) {
        throw createAppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const now = new Date().toISOString();
      const wsId = `ws_${crypto.randomUUID().slice(0, 8)}`;
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const settings = defaultWorkspaceSettings();
      settings.incomingFallbackUserId = userId;

      const ws = {
        id: wsId,
        name: input.workspaceName.trim(),
        type: 'COMPANY' as const,
        ownerUserId: userId,
        outboundSuspended: false,
        outboundSuspendedReason: null,
        settings,
        companyProfile: defaultCompanyProfile(input.workspaceName.trim(), userId),
        createdAt: now,
        updatedAt: now,
      };

      const usr: User = {
        id: userId,
        workspaceId: wsId,
        email: emailLower,
        name: input.name.trim(),
        jobTitle: input.workspaceType === 'COMPANY' ? 'Owner / Admin' : 'Salesperson',
        role: 'ADMIN',
        status: 'ACTIVE',
        emailVerified: false,
        passwordHash: hashPassword(input.password),
        sessionVersion: 1,
        themePreference: 'system',
        timezone: input.timezone || 'America/New_York',
        defaultCallerIdId: null,
        dailyTarget: 30,
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        recoveryCodeHashes: [],
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      const tokens = issueTokens(usr);
      db.workspaces.push(ws);
      db.users.push(usr);
      db.providerConnections.push(...createDefaultProviderConnections(wsId));
      db.recordingPolicies.push(...createDefaultRecordingPolicies(wsId));
      db.refreshTokens.push({
        id: `rt_${crypto.randomUUID().slice(0, 8)}`,
        userId: usr.id,
        workspaceId: wsId,
        tokenHash: hashToken(tokens.refreshToken),
        sessionVersion: usr.sessionVersion,
        expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
        revokedAt: null,
        createdAt: now,
      });
      appendAudit(db, {
        workspaceId: wsId,
        actor: usr,
        action: 'workspace.created',
        resourceType: 'workspace',
        resourceId: wsId,
        metadata: { type: input.workspaceType },
      });
      return { user: toSafeUser(usr), workspace: ws, ...tokens };
    });

    return { ...out, email: getEmailMode() };
  }

  async login(input: { email: string; password: string; totpCode?: string }) {
    const emailLower = input.email.toLowerCase().trim();
    const out = await this.store.withTransaction((db) => {
      const user = db.users.find((u) => u.email === emailLower && !u.deletedAt);
      if (!user || !verifyPassword(input.password, user.passwordHash)) {
        throw createAppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }
      if (user.status !== 'ACTIVE') {
        throw createAppError(403, 'USER_DEACTIVATED', 'This account has been deactivated.');
      }
      if (user.mfaEnabled && user.mfaSecretEncrypted) {
        if (!input.totpCode) {
          return { mfaRequired: true as const };
        }
        const secret = decryptSecret(user.mfaSecretEncrypted);
        const cleanCode = input.totpCode.trim().toUpperCase();
        const recoveryHash = hashToken(cleanCode);
        const recoveryIdx = user.recoveryCodeHashes.indexOf(recoveryHash);
        if (recoveryIdx >= 0) {
          user.recoveryCodeHashes.splice(recoveryIdx, 1);
        } else if (!verifyTotpCode(secret, cleanCode)) {
          throw createAppError(401, 'INVALID_MFA', 'Invalid authenticator or recovery code.');
        }
      }

      const ws = db.workspaces.find((w) => w.id === user.workspaceId)!;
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
      return { mfaRequired: false as const, user: toSafeUser(user), workspace: ws, ...tokens };
    });

    if (out.mfaRequired) return out;
    return { ...out, email: getEmailMode() };
  }

  forgotPassword() {
    return {
      message:
        'If an account with that email exists, reset instructions have been processed. If email is not configured on this server, ask your workspace Admin to generate a one-time reset link.',
    };
  }

  async acceptInvitation(input: { token: string; name: string; password: string }) {
    const tokenHash = hashToken(input.token);
    return this.store.withTransaction((db) => {
      const inv = db.invitations.find((i) => i.tokenHash === tokenHash);
      if (!inv) throw createAppError(400, 'INVITE_INVALID', 'Invitation link is invalid.');
      if (inv.usedAt || inv.deliveryStatus === 'accepted' || inv.deliveryStatus === 'revoked') {
        throw createAppError(400, 'INVITE_ALREADY_USED', 'This invitation link has already been used or revoked.');
      }
      if (new Date(inv.expiresAt).getTime() <= Date.now()) {
        inv.deliveryStatus = 'expired';
        throw createAppError(400, 'INVITE_EXPIRED', 'This invitation link has expired (1 hour limit).');
      }
      const now = new Date().toISOString();
      const usr: User = {
        id: `usr_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: inv.workspaceId,
        email: inv.email,
        name: input.name.trim(),
        jobTitle: inv.role === 'ADMIN' ? 'Admin' : 'Sales Representative',
        role: inv.role,
        status: 'ACTIVE',
        emailVerified: false,
        passwordHash: hashPassword(input.password),
        sessionVersion: 1,
        themePreference: 'system',
        timezone: 'America/New_York',
        defaultCallerIdId: null,
        dailyTarget: 30,
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        recoveryCodeHashes: [],
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      inv.usedAt = now;
      inv.deliveryStatus = 'accepted';
      db.users.push(usr);
      appendAudit(db, {
        workspaceId: inv.workspaceId,
        actor: usr,
        action: 'invitation.accepted',
        resourceType: 'invitation',
        resourceId: inv.id,
        metadata: { email: inv.email },
      });
      const ws = db.workspaces.find((w) => w.id === inv.workspaceId)!;
      const tokens = issueTokens(usr);
      return { user: toSafeUser(usr), workspace: ws, ...tokens };
    });
  }

  async resetPassword(input: { token: string; newPassword: string }) {
    const tokenHash = hashToken(input.token);
    await this.store.withTransaction((db) => {
      const rec = db.passwordResetTokens.find((t) => t.tokenHash === tokenHash);
      if (!rec || rec.usedAt || new Date(rec.expiresAt).getTime() <= Date.now()) {
        throw createAppError(400, 'RESET_TOKEN_INVALID', 'Password reset link is invalid, expired, or already used.');
      }
      const user = db.users.find((u) => u.id === rec.userId && u.workspaceId === rec.workspaceId);
      if (!user) throw createAppError(404, 'USER_NOT_FOUND', 'Account not found.');
      user.passwordHash = hashPassword(input.newPassword);
      user.sessionVersion += 1;
      user.updatedAt = new Date().toISOString();
      rec.usedAt = new Date().toISOString();
      for (const rt of db.refreshTokens) {
        if (rt.userId === user.id && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
      }
      appendAudit(db, {
        workspaceId: user.workspaceId,
        actor: user,
        action: 'user.password_reset_completed',
        resourceType: 'user',
        resourceId: user.id,
      });
    });
    return { ok: true, message: 'Password updated and all previous sessions revoked.' };
  }
}
