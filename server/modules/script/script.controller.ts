import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { ScriptService } from './script.service.ts';
import { adminCreateScriptSchema, createScriptSchema, updateScriptSchema } from './script.validation.ts';

export class ScriptController {
  constructor(private readonly service: ScriptService) {}

  create = async (req: AuthRequest, res: Response) => {
    const parsed = createScriptSchema.parse(req.body);
    const script = await this.service.create(req.authWorkspaceId!, req.authUser!, parsed, false);
    res.status(201).json({ script });
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateScriptSchema.parse(req.body);
    const script = await this.service.update(req.authWorkspaceId!, req.authUser!.id, req.params.id, parsed);
    res.json({ script });
  };

  duplicate = async (req: AuthRequest, res: Response) => {
    const script = await this.service.duplicate(req.authWorkspaceId!, req.authUser!.id, req.params.id);
    res.status(201).json({ script });
  };

  remove = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.archive(req.authWorkspaceId!, req.authUser!.id, req.params.id));
  };

  adminCreate = async (req: AuthRequest, res: Response) => {
    const parsed = adminCreateScriptSchema.parse(req.body);
    const script = await this.service.create(
      req.authWorkspaceId!,
      req.authUser!,
      { ...parsed, sections: [], objections: [] },
      true
    );
    res.status(201).json({ script });
  };
}
