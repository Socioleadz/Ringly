import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { ReminderController } from './reminder.controller.ts';
import { ReminderService } from './reminder.service.ts';

export function createReminderRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new ReminderController(new ReminderService(store));

  router.get('/reminders', requireAuth, asyncHandler(controller.list));
  router.post('/reminders', requireAuth, asyncHandler(controller.create));
  router.patch('/reminders/:id', requireAuth, asyncHandler(controller.update));
  router.delete('/reminders/:id', requireAuth, asyncHandler(controller.remove));

  return router;
}
