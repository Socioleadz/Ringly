import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { NotificationController } from './notification.controller.ts';
import { NotificationService } from './notification.service.ts';

export function createNotificationRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new NotificationController(new NotificationService(store));

  router.post('/notifications/read-all', requireAuth, asyncHandler(controller.markAllRead));

  return router;
}
