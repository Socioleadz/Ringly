import { httpClient } from '../api/httpClient';

export const notificationService = {
  markAllRead: () => httpClient.post<{ ok: boolean }>('/notifications/read-all'),
};
