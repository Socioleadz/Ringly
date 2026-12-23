import { NextFunction, Request, Response } from 'express';

export function createRateLimiter(options: { windowMs: number; max: number; code?: string; message?: string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  // Periodically prune expired buckets to avoid unbounded memory growth
  const pruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits.entries()) {
      if (v.resetAt < now) hits.delete(k);
    }
  }, options.windowMs * 2);
  pruneTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const bucket = hits.get(key);
    if (!bucket || bucket.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      return res.status(429).json({
        error: {
          code: options.code || 'RATE_LIMITED',
          message: options.message || 'Too many requests. Please try again shortly.',
        },
      });
    }
    return next();
  };
}

export const authRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 40,
  code: 'RATE_LIMITED',
  message: 'Too many auth requests. Try again shortly.',
});
