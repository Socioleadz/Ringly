import { httpClient } from '../api/httpClient';
import type { CallRecord } from '../lib/types';

export interface AuthorizeCallResponse {
  reservation: { id: string; expiresAt: string; heldAmountUsd: number };
  destinationE164: string;
  recentlyContactedWarning: boolean;
  recentlyContactedAt: string | null;
  recordingPolicy: {
    enabled: boolean;
    method: string;
    jurisdiction: string;
    version: number;
    announcementText: string;
  } | null;
}

export const callService = {
  authorize: (payload: { callerIdId: string; destination: string; contactId?: string | null }) =>
    httpClient.post<AuthorizeCallResponse>('/calls/authorize', payload),

  initiate: (payload: {
    reservationId: string;
    recordingRequested?: boolean;
    consentDecision?: 'granted' | 'refused' | 'pending';
    dtmfDigit?: string;
    simulateLostProviderResponse?: boolean;
  }) => httpClient.post<{ call: CallRecord; reservation: { state: string } }>('/calls/initiate', payload),

  complete: (
    callId: string,
    payload: {
      outcome: string;
      privateNotes?: string;
      durationSeconds?: number;
      callbackDueAt?: string;
    }
  ) =>
    httpClient.post<{ call: CallRecord; followUp: { title: string } | null; suppressed: boolean }>(
      `/calls/${callId}/complete`,
      payload
    ),

  getById: (callId: string) => httpClient.get<{ call: CallRecord }>(`/calls/${callId}`),

  cancelReservation: (reservationId: string) =>
    httpClient.post<{ reservation: unknown }>(`/reservations/${reservationId}/cancel`),

  manualReleaseReservation: (reservationId: string, reason: string) =>
    httpClient.post<{ reservation: unknown }>(`/admin/reservations/${reservationId}/release`, { reason }),

  simulateIncoming: (payload: { from: string; toCallerIdE164: string; providerId?: string }) =>
    httpClient.post<{ routedUserName: string; routingReason: string }>('/calls/simulate-incoming', payload),
};
