import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { CallController } from './call.controller.ts';
import { CallService } from './call.service.ts';

export function createCallRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new CallController(new CallService(store));

  router.post('/calls/authorize', requireAuth, asyncHandler(controller.authorize));
  router.post('/calls/initiate', requireAuth, asyncHandler(controller.initiate));
  router.post('/calls/:id/complete', requireAuth, asyncHandler(controller.complete));
  router.get('/calls/:id', requireAuth, asyncHandler(controller.getById));
  router.post('/calls/simulate-incoming', requireAuth, asyncHandler(controller.simulateIncoming));
  router.post('/reservations/:id/cancel', requireAuth, asyncHandler(controller.cancelReservation));
  router.post('/admin/reservations/:id/release', requireAuth, requireAdmin, asyncHandler(controller.manualRelease));

  return router;
}
