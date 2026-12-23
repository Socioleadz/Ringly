import { z } from 'zod';

export const authorizeCallSchema = z.object({
  callerIdId: z.string().min(1),
  destination: z.string().min(2).max(40),
  contactId: z.string().nullable().optional(),
});

export const initiateCallSchema = z.object({
  reservationId: z.string().min(1),
  destinationE164: z.string().optional(),
  callerIdId: z.string().optional(),
  recordingRequested: z.boolean().optional().default(true),
  consentDecision: z.enum(['granted', 'refused', 'pending']).optional(),
  dtmfDigit: z.string().max(2).optional(),
  simulateLostProviderResponse: z.boolean().optional(),
});

export const completeCallSchema = z.object({
  outcome: z.enum([
    'no_answer',
    'voicemail',
    'gatekeeper',
    'talked_no_booking',
    'callback',
    'meeting_booked',
    'not_interested',
    'no_fit',
    'wrong_number',
    'asked_not_to_call',
  ]),
  privateNotes: z.string().max(4000).optional(),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  callbackDueAt: z.string().optional(),
});

export const simulateIncomingSchema = z.object({
  from: z.string().min(4),
  toCallerIdE164: z.string().min(4),
  providerId: z.enum(['signalwire', 'twilio', 'telnyx', 'plivo', 'vonage']).default('signalwire'),
});

export const manualReleaseReservationSchema = z.object({
  reason: z.string().min(5).max(300),
});
