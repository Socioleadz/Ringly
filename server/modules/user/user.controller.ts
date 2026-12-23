import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { setRefreshCookie } from '../../utils/cookies.ts';
import { UserService } from './user.service.ts';
import {
  adminUpdateUserSchema,
  changePasswordSchema,
  deactivateUserSchema,
  inviteUserSchema,
  updateMeSchema,
  verifyMfaSchema,
} from './user.validation.ts';

export class UserController {
  constructor(private readonly service: UserService) {}

  updateMe = async (req: AuthRequest, res: Response) => {
    const parsed = updateMeSchema.parse(req.body);
    const user = await this.service.updateMe(req.authWorkspaceId!, req.authUser!.id, parsed);
    res.json({ user });
  };

  changePassword = async (req: AuthRequest, res: Response) => {
    const parsed = changePasswordSchema.parse(req.body);
    const tokens = await this.service.changePassword(req.authUser!.id, parsed);
    setRefreshCookie(res, tokens.refreshToken);
    res.json({ ok: true, accessToken: tokens.accessToken, message: 'Password updated and other sessions revoked.' });
  };

  setupMfa = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.setupMfa(req.authUser!));
  };

  verifyMfa = async (req: AuthRequest, res: Response) => {
    const { code } = verifyMfaSchema.parse(req.body);
    res.json(await this.service.verifyMfa(req.authUser!.id, code));
  };

  inviteUser = async (req: AuthRequest, res: Response) => {
    const parsed = inviteUserSchema.parse(req.body);
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const result = await this.service.inviteUser(req.authWorkspaceId!, req.authUser!, baseUrl, parsed);
    res.status(201).json(result);
  };

  generateResetLink = async (req: AuthRequest, res: Response) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json(await this.service.generateResetLink(req.authWorkspaceId!, req.authUser!, req.params.id, baseUrl));
  };

  adminUpdateUser = async (req: AuthRequest, res: Response) => {
    const parsed = adminUpdateUserSchema.parse(req.body);
    const user = await this.service.adminUpdateUser(req.authWorkspaceId!, req.authUser!, req.params.id, req.body, parsed);
    res.json({ user });
  };

  deleteUser = async (req: AuthRequest, res: Response) => {
    const reassignToUserId =
      typeof req.query.reassignToUserId === 'string' && req.query.reassignToUserId ? req.query.reassignToUserId : null;
    res.json(await this.service.deleteUser(req.authWorkspaceId!, req.authUser!, req.params.id, reassignToUserId));
  };

  deactivateUser = async (req: AuthRequest, res: Response) => {
    const { reassignToUserId } = deactivateUserSchema.parse(req.body || {});
    res.json(
      await this.service.deactivateUser(req.authWorkspaceId!, req.authUser!, req.params.id, reassignToUserId ?? null)
    );
  };
}
