import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { TargetController } from './target.controller.ts';
import { TargetService } from './target.service.ts';

export function createTargetRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new TargetController(new TargetService(store));

  router.patch('/admin/targets', requireAuth, requireAdmin, asyncHandler(controller.update));
  router.post('/admin/targets/bulk', requireAuth, requireAdmin, asyncHandler(controller.bulkAssign));

  return router;
}
