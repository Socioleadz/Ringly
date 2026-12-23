import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { SuppressionReason, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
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
    return this.store.withTransaction((db) => {
      const existing = db.suppressionEntries.find(
        (s) => s.workspaceId === workspaceId && s.phoneE164 === norm.e164 && s.active
      );
      if (existing) return existing;
      const rec = {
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
        createdAt: new Date().toISOString(),
      };
      db.suppressionEntries.unshift(rec);
      appendAudit(db, {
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
    return this.store.withTransaction((db) => {
      const rec = db.suppressionEntries.find((s) => s.id === id && s.workspaceId === workspaceId);
      if (!rec) throw createAppError(404, 'NOT_FOUND', 'Suppression entry not found.');
      if (rec.externalLegalBlock) {
        throw createAppError(403, 'LEGAL_BLOCK_IMMUTABLE', 'External or legal blocks cannot be removed by Admin.');
      }
      rec.active = false;
      rec.removedByUserId = actor.id;
      rec.removedReason = reason;
      rec.removedAt = new Date().toISOString();
      appendAudit(db, {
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
