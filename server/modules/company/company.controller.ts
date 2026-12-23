import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { CompanyService } from './company.service.ts';
import { updateCompanySchema } from './company.validation.ts';

export class CompanyController {
  constructor(private readonly service: CompanyService) {}

  getPublic = async (_req: AuthRequest, res: Response) => {
    res.json(await this.service.getPublicCompany());
  };

  update = async (req: AuthRequest, res: Response) => {
    const parsed = updateCompanySchema.parse(req.body);
    const company = await this.service.updateCompany(req.authWorkspaceId!, req.authUser!, parsed);
    res.json({ company });
  };
}
