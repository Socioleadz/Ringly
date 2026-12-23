import { useCallback, useState } from 'react';
import { complianceService } from '../services/compliance.service';

export function useCompliance() {
  const [loading, setLoading] = useState(false);

  const updateSettings = useCallback(async (payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await complianceService.updateSettings(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateRecordingPolicy = useCallback(async (id: string, payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await complianceService.updateRecordingPolicy(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, updateSettings, updateRecordingPolicy };
}
