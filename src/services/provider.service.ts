import { httpClient } from '../api/httpClient';
import type { ProviderView } from '../lib/types';

export interface ProviderVerifyResponse {
  provider: ProviderView;
  verified: boolean;
  accountLabel?: string;
  capabilitiesDetected?: Record<string, boolean | string | string[]>;
  error?: string;
}

export const providerService = {
  update: (
    id: string,
    payload: {
      enabled?: boolean;
      credentials?: Record<string, string>;
      providerSpendCapUsd?: number | null;
      geoPermissionsConfigured?: string[];
    }
  ) => httpClient.patch<{ provider: ProviderView }>(`/admin/providers/${id}`, payload),

  verify: (id: string) => httpClient.post<ProviderVerifyResponse>(`/admin/providers/${id}/verify`),

  clearCredentials: (id: string) =>
    httpClient.delete<{ provider: ProviderView }>(`/admin/providers/${id}/credentials`),

  createCallerId: (payload: Record<string, unknown>) =>
    httpClient.post<{ callerId: unknown }>('/admin/caller-ids', payload),

  updateCallerId: (id: string, payload: Record<string, unknown>) =>
    httpClient.patch<{ callerId: unknown }>(`/admin/caller-ids/${id}`, payload),
};
