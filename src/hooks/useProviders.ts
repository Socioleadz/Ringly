import { useCallback, useState } from 'react';
import { providerService } from '../services/provider.service';

export function useProviders() {
  const [loading, setLoading] = useState(false);

  const updateProvider = useCallback(async (id: string, payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await providerService.update(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const createCallerId = useCallback(async (payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await providerService.createCallerId(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateCallerId = useCallback(async (id: string, payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await providerService.updateCallerId(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, updateProvider, createCallerId, updateCallerId };
}
