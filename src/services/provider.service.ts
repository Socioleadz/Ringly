import { httpClient } from '../api/httpClient';

export const providerService = {
  update: (id: string, payload: Record<string, unknown>) =>
    httpClient.patch<{ provider: unknown }>(`/admin/providers/${id}`, payload),

  createCallerId: (payload: Record<string, unknown>) =>
    httpClient.post<{ callerId: unknown }>('/admin/caller-ids', payload),

  updateCallerId: (id: string, payload: Record<string, unknown>) =>
    httpClient.patch<{ callerId: unknown }>(`/admin/caller-ids/${id}`, payload),
};
