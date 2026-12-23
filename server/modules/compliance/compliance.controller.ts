import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { ComplianceService } from './compliance.service.ts';
import { updateRecordingPolicySchema, updateWorkspaceSettingsSchema } from './compliance.validation.ts';

export class ComplianceController {
  constructor(private readonly service: ComplianceService) {}

  updateSettings = async (req: AuthRequest, res: Response) => {
    const parsed = updateWorkspaceSettingsSchema.parse(req.body);
    const workspace = await this.service.updateSettings(req.authWorkspaceId!, req.authUser!, parsed);
    res.json({ workspace });
  };

  updateRecordingPolicy = async (req: AuthRequest, res: Response) => {
    const parsed = updateRecordingPolicySchema.parse(req.body);
    const policy = await this.service.updateRecordingPolicy(
      req.authWorkspaceId!,
      req.authUser!,
      req.params.id,
      parsed
    );
    res.json({ policy });
  };
}
