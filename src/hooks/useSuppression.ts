import { useCallback, useState } from 'react';
import { suppressionService } from '../services/suppression.service';

export function useSuppression() {
  const [loading, setLoading] = useState(false);

  const addSuppression = useCallback(async (payload: Parameters<typeof suppressionService.add>[0]) => {
    setLoading(true);
    try {
      return await suppressionService.add(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const removeSuppression = useCallback(async (id: string, reason: string) => {
    setLoading(true);
    try {
      return await suppressionService.remove(id, reason);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, addSuppression, removeSuppression };
}
