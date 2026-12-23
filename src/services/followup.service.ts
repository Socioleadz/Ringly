import { httpClient } from '../api/httpClient';
import type { FollowUp } from '../lib/types';

export const followUpService = {
  create: (payload: {
    contactId?: string | null;
    contactName?: string;
    companyName?: string;
    phone?: string;
    title: string;
    dueAt: string;
    timezone?: string;
    notes?: string;
  }) => httpClient.post<{ followUp: FollowUp }>('/follow-ups', payload),

  update: (
    id: string,
    payload: {
      title?: string;
      contactId?: string | null;
      status?: FollowUp['status'];
      dueAt?: string;
      timezone?: string;
      notes?: string;
    }
  ) => httpClient.patch<{ followUp: FollowUp }>(`/follow-ups/${id}`, payload),

  remove: (id: string) => httpClient.delete<{ ok: boolean }>(`/follow-ups/${id}`),
};
