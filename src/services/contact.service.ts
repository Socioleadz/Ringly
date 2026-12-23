import { httpClient } from '../api/httpClient';
import type { Contact } from '../lib/types';

export const contactService = {
  list: (filters?: { q?: string; categoryId?: string; stage?: string }) => {
    const params = new URLSearchParams();
    if (filters?.q) params.set('q', filters.q);
    if (filters?.categoryId) params.set('categoryId', filters.categoryId);
    if (filters?.stage) params.set('stage', filters.stage);
    const qs = params.toString();
    return httpClient.get<{ contacts: Contact[] }>(`/contacts${qs ? `?${qs}` : ''}`);
  },
  create: (payload: Record<string, unknown>) =>
    httpClient.post<{ contact: Contact }>('/contacts', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    httpClient.patch<{ contact: Contact }>(`/contacts/${id}`, payload),
  importCsv: (rows: Array<Record<string, string>>) =>
    httpClient.post<{
      inserted: number;
      duplicatesSkipped: number;
      suppressedFlagged: number;
      errors: Array<{ row: number; reason: string }>;
    }>('/contacts/import-csv', { rows }),
  exportCsv: (scope: 'all' | 'assigned') =>
    httpClient.get<string>(`/contacts/export-csv?scope=${scope}`),
};
