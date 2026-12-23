import { z } from 'zod';

export const updateWorkspaceSettingsSchema = z.object({
  workspaceName: z.string().min(2).max(100).optional(),
  outboundSuspended: z.boolean().optional(),
  outboundSuspendedReason: z.string().max(300).nullable().optional(),
  settings: z
    .object({
      recentlyContactedWindowHours: z.number().finite().int().min(1, 'Minimum 1 hour').max(720).optional(),
      recentlyContactedCooldownEnforced: z.boolean().optional(),
      defaultRingTimeoutSeconds: z.number().finite().int().min(10, 'Minimum 10 seconds').max(120).optional(),
      maxCallDurationSeconds: z.number().finite().int().min(60, 'Minimum 60 seconds').max(7200).optional(),
      callsPerMinuteLimit: z.number().finite().int().min(1, 'Minimum 1 call/min').max(60).optional(),
      callsPerHourLimit: z.number().finite().int().min(1, 'Minimum 1 call/hr').max(500).optional(),
      callsPerDayLimit: z.number().finite().int().min(1, 'Minimum 1 call/day').max(5000).optional(),
      workspaceDailySpendCapUsd: z.number().finite().min(0.1, 'Minimum $0.10').max(100000).optional(),
      workspaceMonthlySpendCapUsd: z.number().finite().min(1, 'Minimum $1').max(1000000).optional(),
      userDailySpendCapUsd: z.number().finite().min(0.1, 'Minimum $0.10').max(50000).optional(),
      userMonthlySpendCapUsd: z.number().finite().min(1, 'Minimum $1').max(500000).optional(),
      callingHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      callingHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      callingDays: z.array(z.number().int().min(0).max(6)).optional(),
      allowUsersCsvImport: z.boolean().optional(),
      allowUsersBulkEdit: z.boolean().optional(),
      allowUsersExportAssigned: z.boolean().optional(),
      voicemailGreetingText: z.string().max(600).optional(),
      recordingRetentionDays: z.number().finite().int().min(7, 'Minimum 7 days').max(3650).optional(),
      personalTargetMaxPerDay: z.number().finite().int().min(1, 'Minimum 1 call/day').max(500).optional(),
    })
    .optional(),
});

export const updateRecordingPolicySchema = z.object({
  enabled: z.boolean().optional(),
  consentMethod: z.enum(['dtmf_keypress', 'verbal_logged', 'announcement_only', 'disabled']).optional(),
  announcementText: z.string().max(500).optional(),
  legalApprovalNote: z.string().max(400).optional(),
});
