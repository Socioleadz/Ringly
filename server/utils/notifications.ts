import crypto from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { mapNotificationRow, type PrismaTx } from '../database/mappers.ts';
import type { NotificationRecord } from '../database/types.ts';
import { broadcastDomainEvent } from './events.ts';

type NotificationDb = PrismaClient | PrismaTx;

export async function createAndEmitNotification(
  db: NotificationDb,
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
): Promise<NotificationRecord | null> {
  if (input.dedupeKey) {
    const existing = await db.notification.findFirst({
      where: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        dedupeKey: input.dedupeKey,
      },
      select: { id: true },
    });
    if (existing) return null;
  }

  const row = await db.notification.create({
    data: {
      id: `ntf_${crypto.randomUUID().slice(0, 10)}`,
      workspaceId: input.workspaceId,
      userId: input.userId,
      event: input.event,
      title: input.title,
      message: input.message,
      severity: input.severity ?? 'info',
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
      dedupeKey: input.dedupeKey ?? null,
      read: false,
      createdAt: new Date(),
    },
  });
  const ntf = mapNotificationRow(row);

  broadcastDomainEvent({
    event: input.event,
    workspaceId: input.workspaceId,
    userId: input.userId,
    adminOnly: input.adminOnly,
    payload: { notification: ntf },
  });
  return ntf;
}
