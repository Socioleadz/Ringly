import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { asJson, mapCallScriptRow } from '../../database/mappers.ts';
import type { CallScript, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';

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
    return this.store.withDbTransaction(async (tx) => {
      const now = new Date();
      const row = await tx.callScript.create({
        data: {
          id: `scr_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          ownerUserId: owner.id,
          title: input.title.trim(),
          categoryId: input.categoryId,
          opening: input.opening.trim(),
          sections: asJson(input.sections),
          objections: asJson(input.objections),
          closing: input.closing.trim(),
          archived: false,
          createdAt: now,
          updatedAt: now,
        },
      });
      const s = mapCallScriptRow(row);
      if (audit) {
        await createAuditLog(tx, {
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
    const existing = await this.store.prisma.callScript.findFirst({
      where: { id, workspaceId, ownerUserId: ownerId, archived: false },
    });
    if (!existing) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found in your personal library.');

    const row = await this.store.prisma.callScript.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.opening !== undefined ? { opening: input.opening.trim() } : {}),
        ...(input.sections !== undefined ? { sections: asJson(input.sections) } : {}),
        ...(input.objections !== undefined ? { objections: asJson(input.objections) } : {}),
        ...(input.closing !== undefined ? { closing: input.closing.trim() } : {}),
        updatedAt: new Date(),
      },
    });
    return mapCallScriptRow(row);
  }

  async duplicate(workspaceId: string, ownerId: string, id: string) {
    const src = await this.store.prisma.callScript.findFirst({
      where: { id, workspaceId, ownerUserId: ownerId, archived: false },
    });
    if (!src) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found.');

    const mapped = mapCallScriptRow(src);
    const now = new Date();
    const row = await this.store.prisma.callScript.create({
      data: {
        id: `scr_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: mapped.workspaceId,
        ownerUserId: ownerId,
        title: `${mapped.title} (Copy)`,
        categoryId: mapped.categoryId,
        opening: mapped.opening,
        sections: asJson(mapped.sections),
        objections: asJson(mapped.objections),
        closing: mapped.closing,
        archived: false,
        createdAt: now,
        updatedAt: now,
      },
    });
    return mapCallScriptRow(row);
  }

  async archive(workspaceId: string, ownerId: string, id: string) {
    const existing = await this.store.prisma.callScript.findFirst({
      where: { id, workspaceId, ownerUserId: ownerId, archived: false },
      select: { id: true },
    });
    if (!existing) throw createAppError(404, 'SCRIPT_NOT_FOUND', 'Script not found.');

    await this.store.prisma.callScript.update({
      where: { id: existing.id },
      data: { archived: true, updatedAt: new Date() },
    });
    return { ok: true };
  }
}
