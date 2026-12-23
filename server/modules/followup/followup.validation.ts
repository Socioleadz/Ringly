import { z } from 'zod';

export const createFollowUpSchema = z.object({
  contactId: z.string().nullable().optional().default(null),
  contactName: z.string().max(120).optional().default(''),
  companyName: z.string().max(150).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  title: z.string().min(2).max(160),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Valid follow-up date & time is required.'),
  timezone: z.string().max(64).optional(),
  notes: z.string().max(2000).optional().default(''),
});

export const updateFollowUpSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  contactId: z.string().nullable().optional(),
  status: z.enum(['pending', 'completed', 'rescheduled', 'cancelled']).optional(),
  dueAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date/time format.').optional(),
  timezone: z.string().max(64).optional(),
  notes: z.string().max(2000).optional(),
});
