import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { RecordingController } from './recording.controller.ts';
import { RecordingService } from './recording.service.ts';

export function createRecordingRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(store);
  const controller = new RecordingController(new RecordingService(store));

  router.post('/calls/:id/recording', requireAuth, asyncHandler(controller.control));
  router.post(
    '/calls/:id/recording/segments',
    requireAuth,
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '15mb' }),
    asyncHandler(controller.uploadSegment)
  );
  router.get('/calls/:id/recording/access', requireAuth, asyncHandler(controller.issueAccess));
  router.get('/calls/:id/recording/stream', asyncHandler(controller.stream));

  return router;
}
