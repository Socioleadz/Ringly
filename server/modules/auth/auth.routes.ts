import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { authRateLimit } from '../../middleware/rateLimit.middleware.ts';
import { AuthController } from './auth.controller.ts';
import { AuthService } from './auth.service.ts';

export function createAuthRoutes(store: RinglyStore) {
  const router = express.Router();
  const controller = new AuthController(new AuthService(store));

  router.post('/auth/register', authRateLimit, asyncHandler(controller.register));
  router.post('/auth/login', authRateLimit, asyncHandler(controller.login));
  router.post('/auth/forgot-password', authRateLimit, asyncHandler(controller.forgotPassword));
  router.post('/auth/invitations/accept', authRateLimit, asyncHandler(controller.acceptInvitation));
  router.post('/auth/reset-password', authRateLimit, asyncHandler(controller.resetPassword));

  return router;
}
