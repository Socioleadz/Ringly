import { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger.ts';
import type { AuthRequest } from './auth.middleware.ts';

export const asyncHandler =
  (fn: (req: AuthRequest, res: Response) => Promise<void> | void) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

const DB_UNAVAILABLE_CODES = new Set([
  'P1000',
  'P1001',
  'P1002',
  'P1003',
  'P1008',
  'P1017',
  'P2024',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08003',
  '08006',
]);

function mapDatabaseError(err: unknown): { status: number; code: string; message: string } | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { code?: string; name?: string; message?: string };
  const code = typeof e.code === 'string' ? e.code : '';
  const name = typeof e.name === 'string' ? e.name : '';
  const msg = typeof e.message === 'string' ? e.message : '';

  if (
    DB_UNAVAILABLE_CODES.has(code) ||
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError' ||
    /can't reach database server|connection terminated|connect econnrefused|server closed the connection/i.test(msg)
  ) {
    return {
      status: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'PostgreSQL database is currently unavailable. No data was modified.',
    };
  }

  if (code === 'P2002') {
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'A record with this unique value already exists.',
    };
  }

  if (code === 'P2003') {
    return {
      status: 409,
      code: 'RELATION_CONFLICT',
      message: 'Operation violates a database relationship constraint.',
    };
  }

  if (code === 'P2025') {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'Requested database record was not found.',
    };
  }

  return null;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'ZodError') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request input.',
        details: (err as { issues?: unknown }).issues,
      },
    });
    return;
  }

  const dbMapped = mapDatabaseError(err);
  if (dbMapped) {
    logger.error('Database error during API request', {
      method: req.method,
      path: req.path,
      code: (err as { code?: string })?.code,
      mappedCode: dbMapped.code,
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(dbMapped.status).json({
      error: {
        code: dbMapped.code,
        message: dbMapped.message,
      },
    });
    return;
  }

  const appErr = err as { statusCode?: number; code?: string; message?: string };
  const status = appErr.statusCode && appErr.statusCode >= 400 && appErr.statusCode < 600 ? appErr.statusCode : 500;
  if (status === 500) {
    logger.error('Unhandled API error', {
      method: req.method,
      path: req.path,
      error: appErr.message || 'Unknown error',
    });
  }
  res.status(status).json({
    error: {
      code: appErr.code || 'INTERNAL_ERROR',
      message: status === 500 ? 'An unexpected server error occurred.' : appErr.message || 'Request failed.',
    },
  });
}
