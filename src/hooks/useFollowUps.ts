import { useCallback, useState } from 'react';
import { followUpService } from '../services/followup.service';

export function useFollowUps() {
  const [loading, setLoading] = useState(false);

  const createFollowUp = useCallback(async (payload: Parameters<typeof followUpService.create>[0]) => {
    setLoading(true);
    try {
      return await followUpService.create(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateFollowUp = useCallback(
    async (id: string, payload: Parameters<typeof followUpService.update>[1]) => {
      setLoading(true);
      try {
        return await followUpService.update(id, payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const deleteFollowUp = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await followUpService.remove(id);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, createFollowUp, updateFollowUp, deleteFollowUp };
}
