import { z } from 'zod';

const scriptSectionSchema = z.object({
  title: z.string().min(1).max(120),
  content: z.string().max(1500),
  prompts: z.array(z.string().max(400)).default([]),
});

const scriptObjectionSchema = z.object({
  trigger: z.string().min(1).max(200),
  response: z.string().min(1).max(1200),
});

export const createScriptSchema = z.object({
  title: z.string().min(2).max(120),
  categoryId: z.string().nullable().optional().default(null),
  opening: z.string().min(1).max(1500),
  sections: z.array(scriptSectionSchema).optional().default([]),
  objections: z.array(scriptObjectionSchema).optional().default([]),
  closing: z.string().max(1000).optional().default(''),
});

export const updateScriptSchema = z.object({
  title: z.string().min(2).max(120).optional(),
  categoryId: z.string().nullable().optional(),
  opening: z.string().min(1).max(1500).optional(),
  sections: z.array(scriptSectionSchema).optional(),
  objections: z.array(scriptObjectionSchema).optional(),
  closing: z.string().max(1000).optional(),
});

export const adminCreateScriptSchema = z.object({
  title: z.string().min(2).max(120),
  categoryId: z.string().nullable().default(null),
  opening: z.string().min(1).max(1500),
  closing: z.string().max(1000).default(''),
});
