import { z } from 'zod';

export const updateMeSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  jobTitle: z.string().max(100).optional(),
  timezone: z.string().max(64).optional(),
  themePreference: z.enum(['light', 'dark', 'system']).optional(),
  defaultCallerIdId: z.string().nullable().optional(),
  dailyTarget: z.number().int().min(1).max(500).optional(),
  notificationsEnabled: z.boolean().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const verifyMfaSchema = z.object({
  code: z.string().min(6).max(12),
});

export const inviteUserSchema = z.object({
  email: z.string().email().max(180),
  name: z.string().min(2).max(100),
  role: z.enum(['ADMIN', 'USER']).default('USER'),
});

export const adminUpdateUserSchema = z.object({
  jobTitle: z.string().max(100).optional(),
  role: z.enum(['ADMIN', 'USER']).optional(),
  status: z.enum(['ACTIVE', 'DEACTIVATED']).optional(),
  defaultCallerIdId: z.string().nullable().optional(),
  dailyTarget: z.number().finite().int().min(1, 'Daily call target must be at least 1').max(500).optional(),
  dailyMeetingTarget: z.number().finite().int().min(0, 'Meeting target cannot be negative').max(200).optional(),
  assignedCallerIdIds: z.array(z.string()).optional(),
});

export const deactivateUserSchema = z.object({
  reassignToUserId: z.string().nullable().optional(),
});
