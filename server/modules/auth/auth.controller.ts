import { Request, Response } from 'express';
import { setRefreshCookie } from '../../utils/cookies.ts';
import { AuthService } from './auth.service.ts';
import {
  acceptInvitationSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.validation.ts';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  register = async (req: Request, res: Response) => {
    const parsed = registerSchema.parse(req.body);
    const result = await this.service.register(parsed);
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({
      accessToken: result.accessToken,
      user: result.user,
      workspace: result.workspace,
      email: result.email,
    });
  };

  login = async (req: Request, res: Response) => {
    const parsed = loginSchema.parse(req.body);
    const result = await this.service.login(parsed);
    if (result.mfaRequired) {
      res.status(200).json({ mfaRequired: true });
      return;
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({
      accessToken: result.accessToken,
      user: result.user,
      workspace: result.workspace,
      email: result.email,
    });
  };

  forgotPassword = async (req: Request, res: Response) => {
    forgotPasswordSchema.parse(req.body);
    res.json(this.service.forgotPassword());
  };

  acceptInvitation = async (req: Request, res: Response) => {
    const parsed = acceptInvitationSchema.parse(req.body);
    const result = await this.service.acceptInvitation(parsed);
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({
      accessToken: result.accessToken,
      user: result.user,
      workspace: result.workspace,
    });
  };

  resetPassword = async (req: Request, res: Response) => {
    const parsed = resetPasswordSchema.parse(req.body);
    res.json(await this.service.resetPassword(parsed));
  };
}
