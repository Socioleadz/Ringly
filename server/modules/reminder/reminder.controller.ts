import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { ReminderService } from './reminder.service.ts';
import { createReminderSchema, updateReminderSchema } from './reminder.validation.ts';

export class ReminderController {
  constructor(private readonly service: ReminderService) {}

  list = async (req: AuthRequest, res: Response) => {
    res.json({ reminders: await this.service.list(req.authWorkspaceId!, req.authUser!.id) });
  };

  create = async (req: AuthRequest, res: Response) => {
    const parsed = createReminderSchema.parse(req.body);
    const reminder = await this.service.create(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ reminder });
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateReminderSchema.parse(req.body);
    const reminder = await this.service.update(req.authWorkspaceId!, req.authUser!.id, req.params.id, parsed);
    res.json({ reminder });
  };

  remove = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.remove(req.authWorkspaceId!, req.authUser!.id, req.params.id));
  };
}
