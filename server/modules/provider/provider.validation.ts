import { z } from 'zod';

export const updateProviderSchema = z.object({
  enabled: z.boolean().optional(),
  credentials: z.record(z.string(), z.string()).optional(),
  providerSpendCapUsd: z.number().min(0).nullable().optional(),
  geoPermissionsConfigured: z.array(z.string().length(2)).optional(),
});

export const createCallerIdSchema = z.object({
  providerConnectionId: z.string().min(1),
  phone: z.string().min(4).max(32),
  label: z.string().min(2).max(100),
  numberType: z.enum(['local', 'toll_free', 'mobile', 'national']).default('local'),
  providerNumberSid: z.string().max(128).optional(),
  permittedCountries: z.array(z.string().length(2)).min(1),
  isSharedPool: z.boolean().default(true),
  assignedUserIds: z.array(z.string()).default([]),
  approvedForOutbound: z.boolean().default(true),
});

export const updateCallerIdSchema = z.object({
  approvedForOutbound: z.boolean().optional(),
  status: z.enum(['active', 'pending_approval', 'suspended']).optional(),
  providerNumberSid: z.string().max(128).nullable().optional(),
  isSharedPool: z.boolean().optional(),
  assignedUserIds: z.array(z.string()).optional(),
  permittedCountries: z.array(z.string().length(2)).optional(),
  providerPermittedCountries: z.array(z.string().length(2)).optional(),
});
