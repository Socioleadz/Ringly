import { NextFunction, Request, Response } from 'express';

export function checkCsrf(req: Request, res: Response, next: NextFunction) {
  const requestedWith = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (requestedWith === 'RinglyClient') return next();
  if (origin && host) {
    try {
      if (new URL(origin).host === host) return next();
    } catch {
      // reject below
    }
    return res.status(403).json({ error: { code: 'CSRF_BLOCKED', message: 'Cross-origin state-changing request rejected.' } });
  }
  return next();
}
