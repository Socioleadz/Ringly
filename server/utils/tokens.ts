import { env } from '../config/env.ts';
import type { User } from '../database/types.ts';
import { generateOpaqueToken, getJwtSecret, getRefreshSecret, signJwt } from './crypto.ts';

export function issueTokens(user: User): { accessToken: string; refreshToken: string } {
  const accessToken = signJwt(
    {
      sub: user.id,
      wid: user.workspaceId,
      role: user.role,
      sv: user.sessionVersion,
    },
    getJwtSecret(),
    env.accessTokenTtlSeconds
  );
  const refreshToken = signJwt(
    {
      sub: user.id,
      wid: user.workspaceId,
      sv: user.sessionVersion,
      jti: generateOpaqueToken(16),
    },
    getRefreshSecret(),
    env.refreshTokenTtlSeconds
  );
  return { accessToken, refreshToken };
}
