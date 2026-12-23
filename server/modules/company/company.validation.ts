import { z } from 'zod';

export const updateCompanySchema = z.object({
  name: z.string().min(2, 'Company name must be at least 2 characters.').max(120),
  address: z.string().max(300).optional().default(''),
  email: z
    .string()
    .max(180)
    .optional()
    .default('')
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.'),
  phone: z.string().max(40).optional().default(''),
  website: z.string().max(240).optional().default(''),
  logoUrl: z.string().max(350_000).optional().default(''),
});
