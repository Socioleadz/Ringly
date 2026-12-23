import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { ContactController } from './contact.controller.ts';
import { ContactService } from './contact.service.ts';

export function createContactRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new ContactController(new ContactService(store));

  router.get('/contacts', requireAuth, asyncHandler(controller.list));
  router.post('/contacts', requireAuth, asyncHandler(controller.create));
  router.patch('/contacts/:id', requireAuth, asyncHandler(controller.update));
  router.post('/contacts/import-csv', requireAuth, asyncHandler(controller.importCsv));
  router.get('/contacts/export-csv', requireAuth, asyncHandler(controller.exportCsv));

  return router;
}
