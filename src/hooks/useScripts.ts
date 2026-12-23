import { useCallback, useState } from 'react';
import { scriptService } from '../services/script.service';

export function useScripts() {
  const [loading, setLoading] = useState(false);

  const createScript = useCallback(async (payload: Parameters<typeof scriptService.create>[0]) => {
    setLoading(true);
    try {
      return await scriptService.create(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateScript = useCallback(async (id: string, payload: Parameters<typeof scriptService.update>[1]) => {
    setLoading(true);
    try {
      return await scriptService.update(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const duplicateScript = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await scriptService.duplicate(id);
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteScript = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await scriptService.remove(id);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, createScript, updateScript, duplicateScript, deleteScript };
}
