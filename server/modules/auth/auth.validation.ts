import { z } from 'zod';

export const registerSchema = z.object({
  workspaceName: z.string().min(2).max(100),
  workspaceType: z.enum(['INDIVIDUAL', 'COMPANY']).optional().default('COMPANY'),
  name: z.string().min(2).max(100),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  timezone: z.string().max(64).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16),
  name: z.string().min(2).max(100),
  password: z.string().min(8).max(128),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});
