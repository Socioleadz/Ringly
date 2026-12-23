import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { CompanyController } from './company.controller.ts';
import { CompanyService } from './company.service.ts';

export function createCompanyRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new CompanyController(new CompanyService(store));

  router.get('/company', asyncHandler(controller.getPublic));
  router.patch('/admin/company', requireAuth, requireAdmin, asyncHandler(controller.update));

  return router;
}
