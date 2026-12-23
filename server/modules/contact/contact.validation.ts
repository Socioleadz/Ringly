import { z } from 'zod';

export const contactStageEnum = z.enum([
  'New',
  'Contacted',
  'Talked',
  'Follow-up',
  'Meeting',
  'Qualified',
  'Closed',
  'Not interested',
]);

export const createContactSchema = z.object({
  company: z.string().max(150).default(''),
  name: z.string().min(1).max(120),
  jobTitle: z.string().max(120).default(''),
  phone: z.string().min(4).max(32),
  mobile: z.string().max(32).optional().default(''),
  email: z.string().max(180).optional().default(''),
  city: z.string().max(80).optional().default(''),
  state: z.string().max(80).optional().default(''),
  country: z.string().length(2).optional().default('US'),
  website: z.string().max(240).optional().default(''),
  linkedinUrl: z.string().max(240).optional().default(''),
  categoryId: z.string().nullable().optional().default(null),
  stage: contactStageEnum.optional().default('New'),
  note: z.string().max(2000).optional().default(''),
});

export const updateContactSchema = z.object({
  company: z.string().max(150).optional(),
  name: z.string().min(1).max(120).optional(),
  jobTitle: z.string().max(120).optional(),
  stage: contactStageEnum.optional(),
  categoryId: z.string().nullable().optional(),
  assignedUserId: z.string().nullable().optional(),
  noteText: z.string().min(1).max(2000).optional(),
  archived: z.boolean().optional(),
});

export const importContactsCsvSchema = z.object({
  rows: z.array(z.record(z.string(), z.string())).min(1).max(1000),
});
