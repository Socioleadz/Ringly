import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { CallScript, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';

export class ScriptService {
  constructor(private readonly store: RinglyStore) {}

  async create(
    workspaceId: string,
    owner: User,
    input: {
      title: string;
      categoryId: string | null;
      opening: string;
      sections: CallScript['sections'];
      objections: CallScript['objections'];
      closing: string;
    },
    audit = false
  ) {
    return this.store.withTransaction((db) => {
      const now = new Date().toISOString();
      const s: CallScript = {
        id: `scr_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        ownerUserId: owner.id,
        title: input.title.trim(),
        categoryId: input.categoryId,
        opening: input.opening.trim(),
        sections: input.sections,
        objections: input.objections,
        closing: input.closing.trim(),
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      db.scripts.unshift(s);
      if (audit) {
        appendAudit(db, {
          workspaceId,
          actor: owner,
          action: 'script.created',
          resourceType: 'script',
          resourceId: s.id,
        });
      }
      return s;
    });
  }

  async update(
    workspaceId: string,
    ownerId: string,
    id: string,
    input: {
      title?: string;
      categoryId?: string | null;
      opening?: string;
      sections?: CallScript['sections'];
      objections?: CallScript['objections'];
      closing?: string;
    }
  ) {
    return this.store.withTransaction((db) => {
      const s = db.scripts.find(
        (x) => x.id === id && x.workspaceId === workspaceId && x.ownerUserId === ownerId && !x.archived
      );
      if (!s) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found in your personal library.');
      if (input.title !== undefined) s.title = input.title.trim();
      if (input.categoryId !== undefined) s.categoryId = input.categoryId;
      if (input.opening !== undefined) s.opening = input.opening.trim();
      if (input.sections !== undefined) s.sections = input.sections;
      if (input.objections !== undefined) s.objections = input.objections;
      if (input.closing !== undefined) s.closing = input.closing.trim();
      s.updatedAt = new Date().toISOString();
      return s;
    });
  }

  async duplicate(workspaceId: string, ownerId: string, id: string) {
    return this.store.withTransaction((db) => {
      const src = db.scripts.find(
        (x) => x.id === id && x.workspaceId === workspaceId && x.ownerUserId === ownerId && !x.archived
      );
      if (!src) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found.');
      const now = new Date().toISOString();
      const copy: CallScript = {
        ...JSON.parse(JSON.stringify(src)),
        id: `scr_${crypto.randomUUID().slice(0, 8)}`,
        ownerUserId: ownerId,
        title: `${src.title} (Copy)`,
        createdAt: now,
        updatedAt: now,
      };
      db.scripts.unshift(copy);
      return copy;
    });
  }

  async archive(workspaceId: string, ownerId: string, id: string) {
    await this.store.withTransaction((db) => {
      const s = db.scripts.find(
        (x) => x.id === id && x.workspaceId === workspaceId && x.ownerUserId === ownerId && !x.archived
      );
      if (!s) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found.');
      s.archived = true;
      s.updatedAt = new Date().toISOString();
    });
    return { ok: true };
  }
}
