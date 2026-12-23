import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { UserController } from './user.controller.ts';
import { UserService } from './user.service.ts';

export function createUserRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new UserController(new UserService(store));

  router.patch('/me', requireAuth, asyncHandler(controller.updateMe));
  router.post('/me/password', requireAuth, asyncHandler(controller.changePassword));
  router.post('/me/mfa/setup', requireAuth, asyncHandler(controller.setupMfa));
  router.post('/me/mfa/verify', requireAuth, asyncHandler(controller.verifyMfa));

  router.post('/admin/invitations', requireAuth, requireAdmin, asyncHandler(controller.inviteUser));
  router.post('/admin/users/:id/reset-link', requireAuth, requireAdmin, asyncHandler(controller.generateResetLink));
  router.patch('/admin/users/:id', requireAuth, requireAdmin, asyncHandler(controller.adminUpdateUser));
  router.delete('/admin/users/:id', requireAuth, requireAdmin, asyncHandler(controller.deleteUser));
  router.post('/admin/users/:id/deactivate', requireAuth, requireAdmin, asyncHandler(controller.deactivateUser));

  return router;
}
