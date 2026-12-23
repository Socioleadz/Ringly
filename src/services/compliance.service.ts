import { httpClient } from '../api/httpClient';

export const complianceService = {
  updateSettings: (payload: Record<string, unknown>) =>
    httpClient.patch<{ workspace: unknown }>('/admin/settings', payload),

  updateRecordingPolicy: (id: string, payload: Record<string, unknown>) =>
    httpClient.patch<{ policy: unknown }>(`/admin/recording-policies/${id}`, payload),
};
