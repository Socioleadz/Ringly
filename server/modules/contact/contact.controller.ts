import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { ContactService } from './contact.service.ts';
import { createContactSchema, importContactsCsvSchema, updateContactSchema } from './contact.validation.ts';

export class ContactController {
  constructor(private readonly service: ContactService) {}

  list = async (req: AuthRequest, res: Response) => {
    const contacts = await this.service.list(req.authWorkspaceId!, {
      q: String(req.query.q || ''),
      categoryId: String(req.query.categoryId || ''),
      stage: String(req.query.stage || ''),
    });
    res.json({ contacts });
  };

  create = async (req: AuthRequest, res: Response) => {
    const parsed = createContactSchema.parse(req.body);
    const contact = await this.service.create(req.authWorkspaceId!, req.authUser!, parsed);
    res.status(201).json({ contact });
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateContactSchema.parse(req.body);
    const contact = await this.service.update(req.authWorkspaceId!, req.authUser!, req.params.id, parsed);
    res.json({ contact });
  };

  importCsv = async (req: AuthRequest, res: Response) => {
    const { rows } = importContactsCsvSchema.parse(req.body);
    res.json(await this.service.importCsv(req.authWorkspaceId!, req.authUser!, rows));
  };

  exportCsv = async (req: AuthRequest, res: Response) => {
    const scope = req.query.scope === 'assigned' ? 'assigned' : 'all';
    const csv = await this.service.exportCsv(req.authWorkspaceId!, req.authUser!, scope);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ringly-contacts-${scope}.csv"`);
    res.send(csv);
  };
}
