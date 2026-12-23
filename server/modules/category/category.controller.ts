import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { CategoryService } from './category.service.ts';
import { createCategorySchema, updateCategorySchema } from './category.validation.ts';

export class CategoryController {
  constructor(private readonly service: CategoryService) {}

  list = async (req: AuthRequest, res: Response) => {
    res.json({ categories: await this.service.list(req.authWorkspaceId!) });
  };

  create = async (req: AuthRequest, res: Response) => {
    const parsed = createCategorySchema.parse(req.body);
    const category = await this.service.create(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ category });
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateCategorySchema.parse(req.body);
    const category = await this.service.update(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json({ category });
  };

  remove = async (req: AuthRequest, res: Response) => {
    const category = await this.service.archive(req.authWorkspaceId!, req.authUser!, req.params.id);
    res.json({ ok: true, category });
  };
}
