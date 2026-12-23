import { z } from 'zod';

export const recordingActionSchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'stop', 'consent_grant', 'consent_refuse']),
  dtmfDigit: z.string().max(2).optional(),
});
