import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { FollowUpController } from './followup.controller.ts';
import { FollowUpService } from './followup.service.ts';

export function createFollowUpRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new FollowUpController(new FollowUpService(store));

  router.post('/follow-ups', requireAuth, asyncHandler(controller.create));
  router.patch('/follow-ups/:id', requireAuth, asyncHandler(controller.update));
  router.delete('/follow-ups/:id', requireAuth, asyncHandler(controller.remove));

  return router;
}
