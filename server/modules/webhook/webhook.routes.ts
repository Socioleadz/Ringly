import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { WebhookController } from './webhook.controller.ts';
import { WebhookService } from './webhook.service.ts';

export function createWebhookRoutes(store: RinglyStore) {
  const router = express.Router();
  const controller = new WebhookController(new WebhookService(store));

  const rawParser = express.raw({ type: '*/*', limit: '2mb' });

  // Answer URLs (support both GET and POST for Twilio/SignalWire/Plivo/Vonage flexibility)
  router.get('/webhooks/:providerId/answer', asyncHandler(controller.answer));
  router.post('/webhooks/:providerId/answer', rawParser, asyncHandler(controller.answer));

  // Recording saved / status callback webhooks
  router.post('/webhooks/:providerId/recording', rawParser, asyncHandler(controller.recording));

  // Primary call lifecycle event webhooks
  router.post('/webhooks/:providerId', rawParser, asyncHandler(controller.ingest));

  return router;
}
