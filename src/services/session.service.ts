import { getAccessToken, httpClient, setAccessToken } from '../api/httpClient';
import type { BootstrapPayload } from '../lib/types';

export const sessionService = {
  refresh: () => httpClient.post<{ accessToken: string }>('/auth/refresh'),
  logout: () => httpClient.post<{ ok: boolean }>('/auth/logout'),
  bootstrap: () => httpClient.get<BootstrapPayload>('/bootstrap'),
  setToken: setAccessToken,
  getToken: getAccessToken,
};
