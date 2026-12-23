import { httpClient } from '../api/httpClient';

export const targetService = {
  update: (payload: { scope: 'team' | 'user'; userId?: string | null; callTarget: number; meetingTarget: number }) =>
    httpClient.patch<{ target: unknown }>('/admin/targets', payload),

  bulkAssign: (payload: { callTarget: number; meetingTarget: number; userIds?: string[] }) =>
    httpClient.post<{ ok: boolean; updatedUsers: number; callTarget: number; meetingTarget: number }>(
      '/admin/targets/bulk',
      payload
    ),
};
