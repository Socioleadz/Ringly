import { useCallback, useState } from 'react';
import { targetService } from '../services/target.service';

export function useTargets() {
  const [loading, setLoading] = useState(false);

  const updateTarget = useCallback(async (payload: Parameters<typeof targetService.update>[0]) => {
    setLoading(true);
    try {
      return await targetService.update(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const bulkAssignTargets = useCallback(async (payload: Parameters<typeof targetService.bulkAssign>[0]) => {
    setLoading(true);
    try {
      return await targetService.bulkAssign(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, updateTarget, bulkAssignTargets };
}
