import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { BootstrapController } from './bootstrap.controller.ts';
import { BootstrapService } from './bootstrap.service.ts';

export function createBootstrapRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new BootstrapController(new BootstrapService(store));

  router.get('/bootstrap', requireAuth, asyncHandler(controller.get));

  return router;
}
