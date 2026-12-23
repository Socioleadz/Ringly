import { useCallback, useState } from 'react';
import { reminderService } from '../services/reminder.service';

export function useReminders() {
  const [loading, setLoading] = useState(false);

  const createReminder = useCallback(async (payload: Parameters<typeof reminderService.create>[0]) => {
    setLoading(true);
    try {
      return await reminderService.create(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateReminder = useCallback(
    async (id: string, payload: Parameters<typeof reminderService.update>[1]) => {
      setLoading(true);
      try {
        return await reminderService.update(id, payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const deleteReminder = useCallback(async (id: string) => {
    setLoading(true);
    try {
      return await reminderService.remove(id);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, createReminder, updateReminder, deleteReminder };
}
