import { z } from 'zod';

export const createCategorySchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().max(200).default(''),
});

export const updateCategorySchema = z.object({
  name: z.string().min(1).max(60).optional(),
  description: z.string().max(200).optional(),
});
