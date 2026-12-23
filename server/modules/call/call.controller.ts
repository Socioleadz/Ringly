import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { CallService } from './call.service.ts';
import {
  authorizeCallSchema,
  completeCallSchema,
  initiateCallSchema,
  manualReleaseReservationSchema,
  simulateIncomingSchema,
} from './call.validation.ts';

export class CallController {
  constructor(private readonly service: CallService) {}

  authorize = async (req: AuthRequest, res: Response) => {
    const parsed = authorizeCallSchema.parse(req.body);
    const result = await this.service.authorize(req.authWorkspaceId!, req.authUser!.id, parsed);
    res.status(201).json(result);
  };

  initiate = async (req: AuthRequest, res: Response) => {
    const parsed = initiateCallSchema.parse(req.body);
    const webhookBaseUrl = `${req.protocol}://${req.get('host')}`;
    const result = await this.service.initiate(req.authWorkspaceId!, req.authUser!.id, webhookBaseUrl, parsed);
    res.json(result);
  };

  complete = async (req: AuthRequest, res: Response) => {
    const parsed = completeCallSchema.parse(req.body);
    const result = await this.service.complete(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json(result);
  };

  getById = async (req: AuthRequest, res: Response) => {
    const call = await this.service.getById(req.authWorkspaceId!, req.authUser!, req.params.id);
    res.json({ call });
  };

  simulateIncoming = async (req: AuthRequest, res: Response) => {
    const parsed = simulateIncomingSchema.parse(req.body);
    res.json(await this.service.simulateIncoming(req.authWorkspaceId!, parsed));
  };

  cancelReservation = async (req: AuthRequest, res: Response) => {
    const reservation = await this.service.cancelReservation(req.authWorkspaceId!, req.authUser!, req.params.id);
    res.json({ reservation });
  };

  manualRelease = async (req: AuthRequest, res: Response) => {
    const { reason } = manualReleaseReservationSchema.parse(req.body);
    const reservation = await this.service.manualRelease(req.authWorkspaceId!, req.authUser!, req.params.id, reason);
    res.json({ reservation });
  };
}
