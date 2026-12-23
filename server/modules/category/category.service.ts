import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';

export class CategoryService {
  constructor(private readonly store: RinglyStore) {}

  async list(workspaceId: string) {
    const snap = await this.store.getSnapshot();
    return snap.categories.filter((c) => c.workspaceId === workspaceId && !c.archived);
  }

  async create(workspaceId: string, actor: User, input: { name: string; description: string }) {
    return this.store.withTransaction((db) => {
      const dup = db.categories.some(
        (x) => x.workspaceId === workspaceId && !x.archived && x.name.toLowerCase() === input.name.trim().toLowerCase()
      );
      if (dup) throw createAppError(409, 'CATEGORY_EXISTS', 'A category with that name already exists.');
      const now = new Date().toISOString();
      const c = {
        id: `cat_${crypto.randomUUID().slice(0, 6)}`,
        workspaceId,
        name: input.name.trim(),
        description: input.description.trim(),
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      db.categories.push(c);
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'category.created',
        resourceType: 'category',
        resourceId: c.id,
        metadata: { name: c.name },
      });
      broadcastDomainEvent({
        event: 'CategoryUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { action: 'created', category: c },
      });
      return c;
    });
  }

  async update(workspaceId: string, actor: User, id: string, input: { name?: string; description?: string }) {
    return this.store.withTransaction((db) => {
      const existing = db.categories.find((c) => c.id === id && c.workspaceId === workspaceId && !c.archived);
      if (!existing) throw createAppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      if (input.name !== undefined) {
        const cleanName = input.name.trim();
        const dup = db.categories.some(
          (x) =>
            x.id !== existing.id &&
            x.workspaceId === workspaceId &&
            !x.archived &&
            x.name.toLowerCase() === cleanName.toLowerCase()
        );
        if (dup) throw createAppError(409, 'CATEGORY_EXISTS', 'Another category already uses that name.');
        existing.name = cleanName;
      }
      if (input.description !== undefined) existing.description = input.description.trim();
      existing.updatedAt = new Date().toISOString();
      // Historical snapshots on calls & follow-ups are intentionally preserved immutable.
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'category.updated',
        resourceType: 'category',
        resourceId: existing.id,
        metadata: { name: existing.name },
      });
      broadcastDomainEvent({
        event: 'CategoryUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { action: 'updated', category: existing },
      });
      return existing;
    });
  }

  async archive(workspaceId: string, actor: User, id: string) {
    return this.store.withTransaction((db) => {
      const existing = db.categories.find((c) => c.id === id && c.workspaceId === workspaceId && !c.archived);
      if (!existing) throw createAppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      existing.archived = true;
      existing.updatedAt = new Date().toISOString();
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'category.deleted',
        resourceType: 'category',
        resourceId: existing.id,
        metadata: { name: existing.name, historicalSnapshotsPreserved: true },
      });
      broadcastDomainEvent({
        event: 'CategoryUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { action: 'deleted', categoryId: existing.id },
      });
      return existing;
    });
  }
}
