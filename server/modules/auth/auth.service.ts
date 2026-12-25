import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import {
  createDefaultProviderConnections,
  createDefaultRecordingPolicies,
  defaultCompanyProfile,
  defaultWorkspaceSettings,
  type RinglyStore,
  toSafeUser,
} from '../../database/index.ts';
import { asJson, asNullableJson, mapUserRow, mapWorkspaceRow } from '../../database/mappers.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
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
    const out = await this.store.withWorkspaceLock('ringly:workspace_registration', async (tx) => {
      const existingWsCount = await tx.workspace.count();
      if (existingWsCount > 0) {
        throw createAppError(
          409,
          'SINGLE_COMPANY_ONLY',
          'This installation is configured for one company only. Ask your administrator for an invitation link to join.'
        );
      }
      const existingUser = await tx.user.findFirst({
        where: { email: emailLower, deletedAt: null },
        select: { id: true },
      });
      if (existingUser) {
        throw createAppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const now = new Date();
      const wsId = `ws_${crypto.randomUUID().slice(0, 8)}`;
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const settings = defaultWorkspaceSettings();
      settings.incomingFallbackUserId = userId;
      const companyProfile = defaultCompanyProfile(input.workspaceName.trim(), userId);

      const wsRow = await tx.workspace.create({
        data: {
          id: wsId,
          name: input.workspaceName.trim(),
          type: 'COMPANY',
          ownerUserId: userId,
          outboundSuspended: false,
          outboundSuspendedReason: null,
          settingsJson: asJson(settings),
          companyProfileJson: asJson(companyProfile),
          createdAt: now,
          updatedAt: now,
        },
      });

      const usrRow = await tx.user.create({
        data: {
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
          dailyMeetingTarget: 3,
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          recoveryCodeHashes: [],
          notificationsEnabled: true,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      });

      const defaultProviders = createDefaultProviderConnections(wsId);
      await tx.providerConnection.createMany({
        data: defaultProviders.map((p) => ({
          id: p.id,
          workspaceId: p.workspaceId,
          providerId: p.providerId,
          displayName: p.displayName,
          mode: 'live',
          enabled: p.enabled,
          status: p.status,
          encryptedCredentials: p.encryptedCredentials,
          credentialFieldsConfigured: p.credentialFieldsConfigured,
          webhookUrlPath: p.webhookUrlPath,
          answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
          voiceCapabilitiesJson: asNullableJson(p.voiceCapabilitiesJson ?? null),
          providerSpendCapUsd: p.providerSpendCapUsd,
          geoPermissionsConfigured: p.geoPermissionsConfigured,
          lastVerifiedAt: p.lastVerifiedAt ? new Date(p.lastVerifiedAt) : null,
          lastError: p.lastError,
          createdAt: now,
          updatedAt: now,
        })),
      });

      const defaultPolicies = createDefaultRecordingPolicies(wsId);
      await tx.recordingPolicy.createMany({
        data: defaultPolicies.map((p) => ({
          id: p.id,
          workspaceId: p.workspaceId,
          jurisdiction: p.jurisdiction,
          label: p.label,
          version: p.version,
          consentMethod: p.consentMethod,
          announcementText: p.announcementText,
          enabled: p.enabled,
          legalApprovalNote: p.legalApprovalNote,
          updatedAt: now,
        })),
      });

      const usr = mapUserRow(usrRow);
      const tokens = issueTokens(usr);
      await tx.refreshToken.create({
        data: {
          id: `rt_${crypto.randomUUID().slice(0, 8)}`,
          userId: usr.id,
          workspaceId: wsId,
          tokenHash: hashToken(tokens.refreshToken),
          sessionVersion: usr.sessionVersion,
          expiresAt: new Date(now.getTime() + 7 * 86400_000),
          revokedAt: null,
          createdAt: now,
        },
      });
      await createAuditLog(tx, {
        workspaceId: wsId,
        actor: usr,
        action: 'workspace.created',
        resourceType: 'workspace',
        resourceId: wsId,
        metadata: { type: input.workspaceType },
      });
      return { user: toSafeUser(usr), workspace: mapWorkspaceRow(wsRow), ...tokens };
    });

    return { ...out, email: getEmailMode() };
  }

  async login(input: { email: string; password: string; totpCode?: string }) {
    const emailLower = input.email.toLowerCase().trim();
    const out = await this.store.withDbTransaction(async (tx) => {
      const userRow = await tx.user.findFirst({
        where: { email: emailLower, deletedAt: null },
      });
      if (!userRow || !verifyPassword(input.password, userRow.passwordHash)) {
        throw createAppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }
      if (userRow.status !== 'ACTIVE') {
        throw createAppError(403, 'USER_DEACTIVATED', 'This account has been deactivated.');
      }

      const user = mapUserRow(userRow);
      if (user.mfaEnabled && user.mfaSecretEncrypted) {
        if (!input.totpCode) {
          return { mfaRequired: true as const };
        }
        const secret = decryptSecret(user.mfaSecretEncrypted);
        const cleanCode = input.totpCode.trim().toUpperCase();
        const recoveryHash = hashToken(cleanCode);
        const recoveryIdx = user.recoveryCodeHashes.indexOf(recoveryHash);
        if (recoveryIdx >= 0) {
          const nextHashes = [...user.recoveryCodeHashes];
          nextHashes.splice(recoveryIdx, 1);
          await tx.user.update({
            where: { id: user.id },
            data: { recoveryCodeHashes: nextHashes, updatedAt: new Date() },
          });
          user.recoveryCodeHashes = nextHashes;
        } else if (!verifyTotpCode(secret, cleanCode)) {
          throw createAppError(401, 'INVALID_MFA', 'Invalid authenticator or recovery code.');
        }
      }

      const wsRow = await tx.workspace.findUnique({ where: { id: user.workspaceId } });
      if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

      const tokens = issueTokens(user);
      const now = new Date();
      await tx.refreshToken.create({
        data: {
          id: `rt_${crypto.randomUUID().slice(0, 8)}`,
          userId: user.id,
          workspaceId: user.workspaceId,
          tokenHash: hashToken(tokens.refreshToken),
          sessionVersion: user.sessionVersion,
          expiresAt: new Date(now.getTime() + 7 * 86400_000),
          revokedAt: null,
          createdAt: now,
        },
      });
      return {
        mfaRequired: false as const,
        user: toSafeUser(user),
        workspace: mapWorkspaceRow(wsRow),
        ...tokens,
      };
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
    return this.store.withDbTransaction(async (tx) => {
      const inv = await tx.invitation.findUnique({ where: { tokenHash } });
      if (!inv) throw createAppError(400, 'INVITE_INVALID', 'Invitation link is invalid.');
      if (inv.usedAt || inv.deliveryStatus === 'accepted' || inv.deliveryStatus === 'revoked') {
        throw createAppError(400, 'INVITE_ALREADY_USED', 'This invitation link has already been used or revoked.');
      }
      if (inv.expiresAt.getTime() <= Date.now()) {
        await tx.invitation.update({
          where: { id: inv.id },
          data: { deliveryStatus: 'expired' },
        });
        throw createAppError(400, 'INVITE_EXPIRED', 'This invitation link has expired (1 hour limit).');
      }

      const now = new Date();
      const usrRow = await tx.user.create({
        data: {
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
          dailyMeetingTarget: 3,
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          recoveryCodeHashes: [],
          notificationsEnabled: true,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      });
      await tx.invitation.update({
        where: { id: inv.id },
        data: { usedAt: now, deliveryStatus: 'accepted' },
      });

      const usr = mapUserRow(usrRow);
      await createAuditLog(tx, {
        workspaceId: inv.workspaceId,
        actor: usr,
        action: 'invitation.accepted',
        resourceType: 'invitation',
        resourceId: inv.id,
        metadata: { email: inv.email },
      });
      const wsRow = await tx.workspace.findUnique({ where: { id: inv.workspaceId } });
      if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      const tokens = issueTokens(usr);
      return { user: toSafeUser(usr), workspace: mapWorkspaceRow(wsRow), ...tokens };
    });
  }

  async resetPassword(input: { token: string; newPassword: string }) {
    const tokenHash = hashToken(input.token);
    await this.store.withDbTransaction(async (tx) => {
      const rec = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!rec || rec.usedAt || rec.expiresAt.getTime() <= Date.now()) {
        throw createAppError(400, 'RESET_TOKEN_INVALID', 'Password reset link is invalid, expired, or already used.');
      }
      const userRow = await tx.user.findFirst({
        where: { id: rec.userId, workspaceId: rec.workspaceId },
      });
      if (!userRow) throw createAppError(404, 'USER_NOT_FOUND', 'Account not found.');

      const now = new Date();
      const updatedUser = await tx.user.update({
        where: { id: userRow.id },
        data: {
          passwordHash: hashPassword(input.newPassword),
          sessionVersion: userRow.sessionVersion + 1,
          updatedAt: now,
        },
      });
      await tx.passwordResetToken.update({
        where: { id: rec.id },
        data: { usedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { userId: updatedUser.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await createAuditLog(tx, {
        workspaceId: updatedUser.workspaceId,
        actor: mapUserRow(updatedUser),
        action: 'user.password_reset_completed',
        resourceType: 'user',
        resourceId: updatedUser.id,
      });
    });
    return { ok: true, message: 'Password updated and all previous sessions revoked.' };
  }
}
