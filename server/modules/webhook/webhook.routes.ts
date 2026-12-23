import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { WebhookController } from './webhook.controller.ts';
import { WebhookService } from './webhook.service.ts';

export function createWebhookRoutes(store: RinglyStore) {
  const router = express.Router();
  const controller = new WebhookController(new WebhookService(store));

  router.post('/webhooks/:providerId', express.raw({ type: '*/*', limit: '2mb' }), asyncHandler(controller.ingest));

  return router;
}
