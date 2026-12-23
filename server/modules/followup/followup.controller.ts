import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { FollowUpService } from './followup.service.ts';
import { createFollowUpSchema, updateFollowUpSchema } from './followup.validation.ts';

export class FollowUpController {
  constructor(private readonly service: FollowUpService) {}

  create = async (req: AuthRequest, res: Response) => {
    const parsed = createFollowUpSchema.parse(req.body);
    const followUp = await this.service.create(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ followUp });
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateFollowUpSchema.parse(req.body);
    const followUp = await this.service.update(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json({ followUp });
  };

  remove = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.remove(req.authWorkspaceId!, req.authUser!, req.params.id));
  };
}
