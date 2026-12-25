import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { CallService } from './call.service.ts';
import {
  authorizeCallSchema,
  completeCallSchema,
  initiateCallSchema,
  manualReleaseReservationSchema,
} from './call.validation.ts';

function resolveWebhookBaseUrl(req: AuthRequest): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
    ?.split(',')[0]
    ?.trim() || req.protocol;
  return `${proto}://${req.get('host')}`;
}

export class CallController {
  constructor(private readonly service: CallService) {}

  authorize = async (req: AuthRequest, res: Response) => {
    const parsed = authorizeCallSchema.parse(req.body);
    const result = await this.service.authorize(req.authWorkspaceId!, req.authUser!.id, parsed);
    res.status(201).json(result);
  };

  initiate = async (req: AuthRequest, res: Response) => {
    const parsed = initiateCallSchema.parse(req.body);
    const webhookBaseUrl = resolveWebhookBaseUrl(req);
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
