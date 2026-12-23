import { RinglyStore } from '../../database/index.ts';

export class NotificationService {
  constructor(private readonly store: RinglyStore) {}

  async markAllRead(workspaceId: string, userId: string) {
    await this.store.withTransaction((db) => {
      for (const n of db.notifications) {
        if (n.workspaceId === workspaceId && n.userId === userId) {
          n.read = true;
        }
      }
    });
    return { ok: true };
  }
}
