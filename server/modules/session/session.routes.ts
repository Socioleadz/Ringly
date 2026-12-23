import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { checkCsrf } from '../../middleware/csrf.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { SessionController } from './session.controller.ts';
import { SessionService } from './session.service.ts';

export function createSessionRoutes(store: RinglyStore) {
  const router = express.Router();
  const controller = new SessionController(new SessionService(store));

  router.post('/auth/refresh', checkCsrf, asyncHandler(controller.refresh));
  router.post('/auth/logout', checkCsrf, asyncHandler(controller.logout));

  return router;
}
