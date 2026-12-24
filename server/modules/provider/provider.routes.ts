import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { ProviderController } from './provider.controller.ts';
import { ProviderService } from './provider.service.ts';

export function createProviderRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new ProviderController(new ProviderService(store));

  router.patch('/admin/providers/:id', requireAuth, requireAdmin, asyncHandler(controller.updateProvider));
  router.post('/admin/providers/:id/verify', requireAuth, requireAdmin, asyncHandler(controller.verifyProvider));
  router.delete('/admin/providers/:id/credentials', requireAuth, requireAdmin, asyncHandler(controller.clearCredentials));
  router.post('/admin/caller-ids', requireAuth, requireAdmin, asyncHandler(controller.createCallerId));
  router.patch('/admin/caller-ids/:id', requireAuth, requireAdmin, asyncHandler(controller.updateCallerId));

  return router;
}
