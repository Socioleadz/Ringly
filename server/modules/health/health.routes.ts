import express from 'express';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { healthController } from './health.controller.ts';

export function createHealthRoutes() {
  const router = express.Router();
  router.get('/health', asyncHandler(healthController.health));
  router.get('/health/ready', asyncHandler(healthController.ready));
  router.get('/meta/capabilities', healthController.capabilities);
  return router;
}
