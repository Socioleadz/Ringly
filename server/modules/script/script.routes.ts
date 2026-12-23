import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { ScriptController } from './script.controller.ts';
import { ScriptService } from './script.service.ts';

export function createScriptRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new ScriptController(new ScriptService(store));

  router.post('/scripts', requireAuth, asyncHandler(controller.create));
  router.patch('/scripts/:id', requireAuth, asyncHandler(controller.update));
  router.post('/scripts/:id/duplicate', requireAuth, asyncHandler(controller.duplicate));
  router.delete('/scripts/:id', requireAuth, asyncHandler(controller.remove));
  router.post('/admin/scripts', requireAuth, requireAdmin, asyncHandler(controller.adminCreate));

  return router;
}
