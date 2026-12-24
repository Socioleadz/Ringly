import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { ProviderService } from './provider.service.ts';
import { createCallerIdSchema, updateCallerIdSchema, updateProviderSchema } from './provider.validation.ts';

export class ProviderController {
  constructor(private readonly service: ProviderService) {}

  updateProvider = async (req: AuthRequest, res: Response) => {
    const parsed = updateProviderSchema.parse(req.body);
    const provider = await this.service.updateProvider(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json({ provider });
  };

  verifyProvider = async (req: AuthRequest, res: Response) => {
    const result = await this.service.verifyProvider(req.authWorkspaceId!, req.authUser!, req.params.id);
    res.json(result);
  };

  clearCredentials = async (req: AuthRequest, res: Response) => {
    const provider = await this.service.clearCredentials(req.authWorkspaceId!, req.authUser!, req.params.id);
    res.json({ provider });
  };

  createCallerId = async (req: AuthRequest, res: Response) => {
    const parsed = createCallerIdSchema.parse(req.body);
    const callerId = await this.service.createCallerId(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ callerId });
  };

  updateCallerId = async (req: AuthRequest, res: Response) => {
    const parsed = updateCallerIdSchema.parse(req.body);
    const callerId = await this.service.updateCallerId(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json({ callerId });
  };
}
