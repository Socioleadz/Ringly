import express from 'express';
import { RinglyStore } from '../../database/index.ts';
import { createAuthMiddleware } from '../../middleware/auth.middleware.ts';
import { asyncHandler } from '../../middleware/error.middleware.ts';
import { CategoryController } from './category.controller.ts';
import { CategoryService } from './category.service.ts';

export function createCategoryRoutes(store: RinglyStore) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);
  const controller = new CategoryController(new CategoryService(store));

  router.get('/categories', requireAuth, asyncHandler(controller.list));
  router.post('/categories', requireAuth, requireAdmin, asyncHandler(controller.create));
  router.patch('/categories/:id', requireAuth, requireAdmin, asyncHandler(controller.update));
  router.delete('/categories/:id', requireAuth, requireAdmin, asyncHandler(controller.remove));

  return router;
}
