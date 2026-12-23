import crypto from 'crypto';
import { getEmailMode } from '../../config/env.ts';
import { RinglyStore, toSafeUser } from '../../database/index.ts';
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
    const out = await this.store.withTransaction((db) => {
      const hash = hashToken(refreshTokenCookie);
      const rec = db.refreshTokens.find((r) => r.tokenHash === hash);
      if (!rec || rec.revokedAt || new Date(rec.expiresAt).getTime() <= Date.now()) {
        throw createAppError(401, 'REFRESH_REVOKED', 'Refresh token revoked or expired.');
      }
      const user = db.users.find((u) => u.id === decoded.sub && u.workspaceId === decoded.wid && !u.deletedAt);
      if (!user || user.status !== 'ACTIVE' || user.sessionVersion !== decoded.sv) {
        throw createAppError(401, 'SESSION_REVOKED', 'User session revoked.');
      }
      rec.revokedAt = new Date().toISOString();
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
      const ws = db.workspaces.find((w) => w.id === user.workspaceId)!;
      return { user: toSafeUser(user), workspace: ws, ...tokens };
    });

    return { ...out, email: getEmailMode() };
  }

  async logout(refreshTokenCookie: string | undefined) {
    if (refreshTokenCookie) {
      await this.store.withTransaction((db) => {
        const hash = hashToken(refreshTokenCookie);
        const rec = db.refreshTokens.find((r) => r.tokenHash === hash);
        if (rec) rec.revokedAt = new Date().toISOString();
      });
    }
    return { ok: true };
  }
}
