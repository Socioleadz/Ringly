import { useCallback } from 'react';
import { notificationService } from '../services/notification.service';

export function useNotifications() {
  const markAllRead = useCallback(() => notificationService.markAllRead(), []);
  return { markAllRead };
}
