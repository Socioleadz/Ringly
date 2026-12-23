import { z } from 'zod';

export const updateTargetSchema = z.object({
  scope: z.enum(['team', 'user']),
  userId: z.string().nullable().optional(),
  callTarget: z.number().int().min(1).max(5000),
  meetingTarget: z.number().int().min(0).max(500),
});

export const bulkTargetsSchema = z.object({
  callTarget: z.number().int().min(1).max(500),
  meetingTarget: z.number().int().min(0).max(200).default(3),
  userIds: z.array(z.string()).optional(),
});
