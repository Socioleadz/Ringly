import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { SuppressionService } from './suppression.service.ts';
import { addSuppressionSchema, removeSuppressionSchema } from './suppression.validation.ts';

export class SuppressionController {
  constructor(private readonly service: SuppressionService) {}

  add = async (req: AuthRequest, res: Response) => {
    const parsed = addSuppressionSchema.parse(req.body);
    const entry = await this.service.add(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ entry });
  };

  remove = async (req: AuthRequest, res: Response) => {
    const { reason } = removeSuppressionSchema.parse(req.body);
    const entry = await this.service.remove(req.authWorkspaceId!, req.authUser!, req.params.id, reason);
    res.json({ entry });
  };
}
