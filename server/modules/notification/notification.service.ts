import type { RinglyStore } from '../../database/index.ts';

export class NotificationService {
  constructor(private readonly store: RinglyStore) {}

  async markAllRead(workspaceId: string, userId: string) {
    await this.store.prisma.notification.updateMany({
      where: { workspaceId, userId, read: false },
      data: { read: true },
    });
    return { ok: true };
  }
}
