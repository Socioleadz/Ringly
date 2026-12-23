import express, { Response } from 'express';
import { env } from '../config/env.ts';

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(env.refreshCookieName, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: env.refreshTokenTtlSeconds * 1000,
  } as express.CookieOptions);
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(env.refreshCookieName, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  } as express.CookieOptions);
}
