import { z } from 'zod';

export const reminderTypeEnum = z.enum([
  'personal_followup',
  'callback',
  'task',
  'target_goal',
  'activity',
  'custom',
]);

export const createReminderSchema = z.object({
  title: z.string().min(1).max(160),
  notes: z.string().max(2000).optional().default(''),
  type: reminderTypeEnum.optional().default('task'),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Valid date & time is required.'),
  timezone: z.string().max(64).optional(),
  contactId: z.string().nullable().optional().default(null),
});

export const updateReminderSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  notes: z.string().max(2000).optional(),
  type: reminderTypeEnum.optional(),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date & time.').optional(),
  timezone: z.string().max(64).optional(),
  status: z.enum(['pending', 'completed']).optional(),
  contactId: z.string().nullable().optional(),
});
