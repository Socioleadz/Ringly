import { z } from 'zod';

export const addSuppressionSchema = z.object({
  phone: z.string().min(4).max(32),
  reason: z.enum(['ASKED_NOT_TO_CALL', 'OPT_OUT', 'LEGAL_BLOCK', 'ADMIN_BLOCK']).default('ASKED_NOT_TO_CALL'),
  note: z.string().max(400).optional().default(''),
});

export const removeSuppressionSchema = z.object({
  reason: z.string().min(5).max(300),
});
