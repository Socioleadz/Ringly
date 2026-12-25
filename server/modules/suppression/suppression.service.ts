import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { mapSuppressionEntryRow } from '../../database/mappers.ts';
import type { SuppressionReason, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export class SuppressionService {
  constructor(private readonly store: RinglyStore) {}

  async add(
    workspaceId: string,
    actor: User,
    input: { phone: string; reason: SuppressionReason; note: string }
  ) {
    const norm = normalizePhoneE164(input.phone, 'US');
    if (!norm.valid) throw createAppError(400, 'INVALID_PHONE', norm.error || 'Invalid number.');

    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.suppressionEntry.findFirst({
        where: { workspaceId, phoneE164: norm.e164, active: true },
      });
      if (existing) return mapSuppressionEntryRow(existing);

      const row = await tx.suppressionEntry.create({
        data: {
          id: `sup_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          phoneE164: norm.e164,
          reason: input.reason,
          note: input.note,
          addedByUserId: actor.id,
          addedByName: actor.name,
          externalLegalBlock: false,
          active: true,
          removedByUserId: null,
          removedReason: null,
          removedAt: null,
          createdAt: new Date(),
        },
      });
      const rec = mapSuppressionEntryRow(row);
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'suppression.added',
        resourceType: 'suppression',
        resourceId: norm.e164,
        metadata: { reason: input.reason },
      });
      return rec;
    });
  }

  async remove(workspaceId: string, actor: User, id: string, reason: string) {
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.suppressionEntry.findFirst({
        where: { id, workspaceId },
      });
      if (!existing) throw createAppError(404, 'NOT_FOUND', 'Suppression entry not found.');
      if (existing.externalLegalBlock) {
        throw createAppError(403, 'LEGAL_BLOCK_IMMUTABLE', 'External or legal blocks cannot be removed by Admin.');
      }

      const row = await tx.suppressionEntry.update({
        where: { id: existing.id },
        data: {
          active: false,
          removedByUserId: actor.id,
          removedReason: reason,
          removedAt: new Date(),
        },
      });
      const rec = mapSuppressionEntryRow(row);
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'suppression.removed',
        resourceType: 'suppression',
        resourceId: rec.phoneE164,
        metadata: { reason },
      });
      return rec;
    });
  }
}
