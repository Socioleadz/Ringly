import { httpClient } from '../api/httpClient';
import type { Reminder } from '../lib/types';

export const reminderService = {
  list: () => httpClient.get<{ reminders: Reminder[] }>('/reminders'),
  create: (payload: {
    title: string;
    notes?: string;
    type?: Reminder['type'];
    dueAt: string;
    timezone?: string;
    contactId?: string | null;
  }) => httpClient.post<{ reminder: Reminder }>('/reminders', payload),

  update: (
    id: string,
    payload: {
      title?: string;
      notes?: string;
      type?: Reminder['type'];
      dueAt?: string;
      timezone?: string;
      status?: 'pending' | 'completed';
      contactId?: string | null;
    }
  ) => httpClient.patch<{ reminder: Reminder }>(`/reminders/${id}`, payload),

  remove: (id: string) => httpClient.delete<{ ok: boolean }>(`/reminders/${id}`),
};
