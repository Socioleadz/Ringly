import { httpClient } from '../api/httpClient';
import type { CallScript } from '../lib/types';

export const scriptService = {
  create: (payload: {
    title: string;
    categoryId?: string | null;
    opening: string;
    sections?: CallScript['sections'];
    objections?: CallScript['objections'];
    closing?: string;
  }) => httpClient.post<{ script: CallScript }>('/scripts', payload),

  update: (id: string, payload: Partial<CallScript>) =>
    httpClient.patch<{ script: CallScript }>(`/scripts/${id}`, payload),

  duplicate: (id: string) =>
    httpClient.post<{ script: CallScript }>(`/scripts/${id}/duplicate`),

  remove: (id: string) => httpClient.delete<{ ok: boolean }>(`/scripts/${id}`),
};
