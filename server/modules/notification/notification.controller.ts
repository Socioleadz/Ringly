import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { NotificationService } from './notification.service.ts';

export class NotificationController {
  constructor(private readonly service: NotificationService) {}

  markAllRead = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.markAllRead(req.authWorkspaceId!, req.authUser!.id));
  };
}
