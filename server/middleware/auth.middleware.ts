import { NextFunction, Request, Response } from 'express';
import type { RinglyStore } from '../database/index.ts';
import type { User } from '../database/types.ts';
import { getJwtSecret, verifyJwt } from '../utils/crypto.ts';

export interface AuthRequest extends Request {
  authUser?: User;
  authWorkspaceId?: string;
}

export function createAuthMiddleware(store: RinglyStore) {
  const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      if (!token) {
        return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } });
      }
      const decoded = verifyJwt<{ sub: string; wid: string; sv: number }>(token, getJwtSecret());
      if (!decoded) {
        return res.status(401).json({ error: { code: 'TOKEN_INVALID', message: 'Session expired or invalid.' } });
      }
      const user = await store.findActiveUserById(decoded.sub, decoded.wid);
      if (!user || user.status !== 'ACTIVE' || user.sessionVersion !== decoded.sv) {
        return res.status(401).json({ error: { code: 'SESSION_REVOKED', message: 'Session has been revoked or account deactivated.' } });
      }
      req.authUser = user;
      req.authWorkspaceId = user.workspaceId;
      return next();
    } catch (err) {
      return next(err);
    }
  };

  const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || req.authUser.role !== 'ADMIN') {
      return res.status(403).json({ error: { code: 'ADMIN_REQUIRED', message: 'Administrator permission required.' } });
    }
    return next();
  };

  return { requireAuth, requireAdmin };
}
