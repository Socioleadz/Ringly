import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { SuppressionController } from './suppression.controller.ts';
import { SuppressionService } from './suppression.service.ts';

export function createSuppressionRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new SuppressionController(new SuppressionService(store));

  router.post('/suppression', requireAuth, asyncHandler(controller.add));
  router.post('/suppression/:id/remove', requireAuth, requireAdmin, asyncHandler(controller.remove));

  return router;
}
