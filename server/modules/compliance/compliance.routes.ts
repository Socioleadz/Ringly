import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { ComplianceController } from './compliance.controller.ts';
import { ComplianceService } from './compliance.service.ts';

export function createComplianceRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new ComplianceController(new ComplianceService(store));

  router.patch('/admin/settings', requireAuth, requireAdmin, asyncHandler(controller.updateSettings));
  router.patch('/admin/recording-policies/:id', requireAuth, requireAdmin, asyncHandler(controller.updateRecordingPolicy));

  return router;
}
