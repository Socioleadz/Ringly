import { useCallback, useState } from 'react';
import { categoryService } from '../services/category.service';

export function useCategories() {
  const [loading, setLoading] = useState(false);

  const createCategory = useCallback(async (payload: { name: string; description?: string }) => {
    setLoading(true);
    try {
      return await categoryService.create(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateCategory = useCallback(async (id: string, payload: { name?: string; description?: string }) => {
    setLoading(true);
    try {
      return await categoryService.update(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteCategory = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await categoryService.remove(id);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, createCategory, updateCategory, deleteCategory };
}
