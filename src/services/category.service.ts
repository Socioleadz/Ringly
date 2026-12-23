import { httpClient } from '../api/httpClient';
import type { Category } from '../lib/types';

export const categoryService = {
  list: () => httpClient.get<{ categories: Category[] }>('/categories'),
  create: (payload: { name: string; description?: string }) =>
    httpClient.post<{ category: Category }>('/categories', payload),
  update: (id: string, payload: { name?: string; description?: string }) =>
    httpClient.patch<{ category: Category }>(`/categories/${id}`, payload),
  remove: (id: string) => httpClient.delete<{ ok: boolean; category: Category }>(`/categories/${id}`),
};
