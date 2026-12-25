import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import { type RinglyStore, toSafeUser } from '../../database/index.ts';
import { mapUserRow, mapWorkspaceRow } from '../../database/mappers.ts';
import { createAppError } from '../../utils/appError.ts';
import { getRefreshSecret, hashToken, verifyJwt } from '../../utils/crypto.ts';
import { issueTokens } from '../../utils/tokens.ts';

export class SessionService {
  constructor(private readonly store: RinglyStore) {}

  async refresh(refreshTokenCookie: string | undefined) {
    if (!refreshTokenCookie) {
      throw createAppError(401, 'NO_REFRESH_TOKEN', 'No refresh session found.');
    }
    const decoded = verifyJwt<{ sub: string; wid: string; sv: number }>(refreshTokenCookie, getRefreshSecret());
    if (!decoded) {
      throw createAppError(401, 'INVALID_REFRESH', 'Refresh token invalid or expired.');
    }
    const hash = hashToken(refreshTokenCookie);

    const out = await this.store.withDbTransaction(async (tx) => {
      const rec = await tx.refreshToken.findUnique({ where: { tokenHash: hash } });
      if (!rec || rec.revokedAt || rec.expiresAt.getTime() <= Date.now()) {
        throw createAppError(401, 'REFRESH_REVOKED', 'Refresh token revoked or expired.');
      }
      const userRow = await tx.user.findFirst({
        where: { id: decoded.sub, workspaceId: decoded.wid, deletedAt: null },
      });
      if (!userRow || userRow.status !== 'ACTIVE' || userRow.sessionVersion !== decoded.sv) {
        throw createAppError(401, 'SESSION_REVOKED', 'User session revoked.');
      }
      const wsRow = await tx.workspace.findUnique({ where: { id: userRow.workspaceId } });
      if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

      const user = mapUserRow(userRow);
      const now = new Date();
      await tx.refreshToken.update({
        where: { id: rec.id },
        data: { revokedAt: now },
      });
      const tokens = issueTokens(user);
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
      return { user: toSafeUser(user), workspace: mapWorkspaceRow(wsRow), ...tokens };
    });

    return { ...out, email: getEmailMode() };
  }

  async logout(refreshTokenCookie: string | undefined) {
    if (refreshTokenCookie) {
      const hash = hashToken(refreshTokenCookie);
      await this.store.prisma.refreshToken.updateMany({
        where: { tokenHash: hash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }
}
