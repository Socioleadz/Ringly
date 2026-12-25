import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { mapCategoryRow } from '../../database/mappers.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';

export class CategoryService {
  constructor(private readonly store: RinglyStore) {}

  async list(workspaceId: string) {
    const rows = await this.store.prisma.category.findMany({
      where: { workspaceId, archived: false },
      orderBy: { name: 'asc' },
    });
    return rows.map(mapCategoryRow);
  }

  async create(workspaceId: string, actor: User, input: { name: string; description: string }) {
    const cleanName = input.name.trim();
    const cleanDesc = input.description.trim();

    return this.store.withDbTransaction(async (tx) => {
      const dup = await tx.category.findFirst({
        where: {
          workspaceId,
          archived: false,
          name: { equals: cleanName, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (dup) throw createAppError(409, 'CATEGORY_EXISTS', 'A category with that name already exists.');

      const now = new Date();
      const row = await tx.category.create({
        data: {
          id: `cat_${crypto.randomUUID().slice(0, 6)}`,
          workspaceId,
          name: cleanName,
          description: cleanDesc,
          archived: false,
          createdAt: now,
          updatedAt: now,
        },
      });
      const c = mapCategoryRow(row);
      await createAuditLog(tx, {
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
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.category.findFirst({
        where: { id, workspaceId, archived: false },
      });
      if (!existing) throw createAppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');

      const data: { name?: string; description?: string; updatedAt: Date } = {
        updatedAt: new Date(),
      };
      if (input.name !== undefined) {
        const cleanName = input.name.trim();
        const dup = await tx.category.findFirst({
          where: {
            id: { not: existing.id },
            workspaceId,
            archived: false,
            name: { equals: cleanName, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (dup) throw createAppError(409, 'CATEGORY_EXISTS', 'Another category already uses that name.');
        data.name = cleanName;
      }
      if (input.description !== undefined) data.description = input.description.trim();

      const updated = mapCategoryRow(
        await tx.category.update({
          where: { id: existing.id },
          data,
        })
      );
      // Historical snapshots on calls & follow-ups are intentionally preserved immutable.
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'category.updated',
        resourceType: 'category',
        resourceId: updated.id,
        metadata: { name: updated.name },
      });
      broadcastDomainEvent({
        event: 'CategoryUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { action: 'updated', category: updated },
      });
      return updated;
    });
  }

  async archive(workspaceId: string, actor: User, id: string) {
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.category.findFirst({
        where: { id, workspaceId, archived: false },
      });
      if (!existing) throw createAppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');

      const archived = mapCategoryRow(
        await tx.category.update({
          where: { id: existing.id },
          data: { archived: true, updatedAt: new Date() },
        })
      );
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'category.deleted',
        resourceType: 'category',
        resourceId: archived.id,
        metadata: { name: archived.name, historicalSnapshotsPreserved: true },
      });
      broadcastDomainEvent({
        event: 'CategoryUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { action: 'deleted', categoryId: archived.id },
      });
      return archived;
    });
  }
}
