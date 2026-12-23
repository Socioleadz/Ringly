import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { TargetService } from './target.service.ts';
import { bulkTargetsSchema, updateTargetSchema } from './target.validation.ts';

export class TargetController {
  constructor(private readonly service: TargetService) {}

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateTargetSchema.parse(req.body);
    const target = await this.service.updateTarget(req.authWorkspaceId!, req.authUser!, parsed);
    res.json({ target });
  };

  bulkAssign = async (req: AuthRequest, res: Response) => {
    const parsed = bulkTargetsSchema.parse(req.body);
    res.json(await this.service.bulkAssign(req.authWorkspaceId!, req.authUser!, parsed));
  };
}
