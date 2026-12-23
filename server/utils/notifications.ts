import crypto from 'crypto';
import type { NotificationRecord, RinglyDatabase } from '../database/types.ts';
import { broadcastDomainEvent } from './events.ts';

export function persistAndEmitNotification(
  db: RinglyDatabase,
  input: {
    workspaceId: string;
    userId: string;
    event: string;
    title: string;
    message: string;
    severity?: NotificationRecord['severity'];
    resourceType?: string;
    resourceId?: string;
    dedupeKey?: string;
    adminOnly?: boolean;
  }
): NotificationRecord | null {
  if (input.dedupeKey) {
    const exists = db.notifications.some(
      (n) => n.workspaceId === input.workspaceId && n.userId === input.userId && n.dedupeKey === input.dedupeKey
    );
    if (exists) return null;
  }
  const ntf: NotificationRecord = {
    id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
    workspaceId: input.workspaceId,
    userId: input.userId,
    event: input.event,
    title: input.title,
    message: input.message,
    severity: input.severity ?? 'info',
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    dedupeKey: input.dedupeKey,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(ntf);
  if (db.notifications.length > 1500) db.notifications.length = 1500;

  broadcastDomainEvent({
    event: input.event,
    workspaceId: input.workspaceId,
    userId: input.userId,
    adminOnly: input.adminOnly,
    payload: { notification: ntf },
  });
  return ntf;
}
