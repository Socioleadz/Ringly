import { Request, Response } from 'express';
import { env } from '../../config/env.ts';
import { clearRefreshCookie, setRefreshCookie } from '../../utils/cookies.ts';
import { SessionService } from './session.service.ts';

export class SessionController {
  constructor(private readonly service: SessionService) {}

  refresh = async (req: Request, res: Response) => {
    const rt = req.cookies?.[env.refreshCookieName] as string | undefined;
    try {
      const out = await this.service.refresh(rt);
      setRefreshCookie(res, out.refreshToken);
      res.json({
        accessToken: out.accessToken,
        user: out.user,
        workspace: out.workspace,
        email: out.email,
      });
    } catch (err) {
      const appErr = err as { code?: string };
      if (appErr.code === 'INVALID_REFRESH') clearRefreshCookie(res);
      throw err;
    }
  };

  logout = async (req: Request, res: Response) => {
    const rt = req.cookies?.[env.refreshCookieName] as string | undefined;
    const result = await this.service.logout(rt);
    clearRefreshCookie(res);
    res.json(result);
  };
}
