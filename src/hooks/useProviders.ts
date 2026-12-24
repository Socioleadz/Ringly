import { useCallback, useState } from 'react';
import { providerService } from '../services/provider.service';

export function useProviders() {
  const [loading, setLoading] = useState(false);

  const updateProvider = useCallback(
    async (id: string, payload: Parameters<typeof providerService.update>[1]) => {
      setLoading(true);
      try {
        return await providerService.update(id, payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const verifyProvider = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await providerService.verify(id);
    } finally {
      setLoading(false);
    }
  }, []);

  const clearCredentials = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await providerService.clearCredentials(id);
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

  return { loading, updateProvider, verifyProvider, clearCredentials, createCallerId, updateCallerId };
}
