import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { BootstrapService } from './bootstrap.service.ts';

export class BootstrapController {
  constructor(private readonly service: BootstrapService) {}

  get = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.getBootstrap(req.authWorkspaceId!, req.authUser!));
  };
}
