import { httpClient } from '../api/httpClient';

export const suppressionService = {
  add: (payload: { phone: string; reason?: string; note?: string }) =>
    httpClient.post<{ entry: unknown }>('/suppression', payload),

  remove: (id: string, reason: string) =>
    httpClient.post<{ entry: unknown }>(`/suppression/${id}/remove`, { reason }),
};
