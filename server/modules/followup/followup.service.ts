import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { FollowUp, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { persistAndEmitNotification } from '../../utils/notifications.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export async function runOverdueFollowUpJob(store: RinglyStore): Promise<number> {
  return store.withTransaction((db) => {
    const nowMs = Date.now();
    let alerted = 0;
    for (const fu of db.followUps) {
      if (fu.status === 'pending' && new Date(fu.dueAt).getTime() < nowMs) {
        const res = persistAndEmitNotification(db, {
          workspaceId: fu.workspaceId,
          userId: fu.userId,
          event: 'FollowUpDue',
          title: `Overdue follow-up: ${fu.contactName}`,
          message: fu.title,
          severity: 'warning',
          resourceType: 'follow_up',
          resourceId: fu.id,
          dedupeKey: `overdue-${fu.id}`,
        });
        if (res) alerted += 1;
      }
    }
    return alerted;
  });
}

export class FollowUpService {
  constructor(private readonly store: RinglyStore) {}

  async create(
    workspaceId: string,
    actor: User,
    input: {
      contactId: string | null;
      contactName: string;
      companyName: string;
      phone: string;
      title: string;
      dueAt: string;
      timezone?: string;
      notes: string;
    }
  ) {
    return this.store.withTransaction((db) => {
      const contact = input.contactId
        ? db.contacts.find((c) => c.id === input.contactId && c.workspaceId === workspaceId && !c.archived)
        : undefined;
      if (input.contactId && !contact) {
        throw createAppError(404, 'CONTACT_NOT_FOUND', 'Selected contact not found.');
      }
      const rawPhone = contact?.phoneE164 || input.phone.trim();
      let phoneE164 = rawPhone;
      if (!contact && rawPhone) {
        const norm = normalizePhoneE164(rawPhone, 'US');
        if (norm.valid) phoneE164 = norm.e164;
      }
      const catSnapshot = contact?.categoryId
        ? db.categories.find((c) => c.id === contact.categoryId)?.name ?? contact.categoryNameSnapshot ?? null
        : null;
      const nowIso = new Date().toISOString();
      const created: FollowUp = {
        id: `fu_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        userId: actor.id,
        ownerNameSnapshot: actor.name,
        contactId: contact?.id ?? null,
        contactName: contact?.name || input.contactName.trim() || 'General Follow-Up',
        companyName: contact?.company || input.companyName.trim(),
        phoneE164,
        callId: null,
        categoryId: contact?.categoryId ?? null,
        categoryNameSnapshot: catSnapshot,
        title: input.title.trim(),
        outcomeTrigger: null,
        dueAt: new Date(input.dueAt).toISOString(),
        timezone: input.timezone || actor.timezone || 'UTC',
        status: 'pending',
        notes: input.notes.trim(),
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.followUps.unshift(created);
      broadcastDomainEvent({
        event: 'FollowUpCreated',
        workspaceId,
        userId: actor.id,
        payload: { followUp: created },
      });
      return created;
    });
  }

  async update(
    workspaceId: string,
    actor: User,
    id: string,
    input: {
      title?: string;
      contactId?: string | null;
      status?: FollowUp['status'];
      dueAt?: string;
      timezone?: string;
      notes?: string;
    }
  ) {
    return this.store.withTransaction((db) => {
      const fu = db.followUps.find((f) => f.id === id && f.workspaceId === workspaceId);
      if (!fu || (actor.role !== 'ADMIN' && fu.userId !== actor.id)) {
        throw createAppError(404, 'NOT_FOUND', 'Follow-up not found.');
      }
      if (input.title !== undefined) fu.title = input.title.trim();
      if (input.contactId !== undefined) {
        if (input.contactId === null) {
          fu.contactId = null;
        } else {
          const c = db.contacts.find((x) => x.id === input.contactId && x.workspaceId === workspaceId);
          if (!c) throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found.');
          fu.contactId = c.id;
          fu.contactName = c.name;
          fu.companyName = c.company;
          fu.phoneE164 = c.phoneE164;
          fu.categoryId = c.categoryId;
          fu.categoryNameSnapshot = c.categoryId
            ? db.categories.find((cat) => cat.id === c.categoryId)?.name ?? c.categoryNameSnapshot ?? null
            : null;
        }
      }
      if (input.dueAt !== undefined) fu.dueAt = new Date(input.dueAt).toISOString();
      if (input.timezone !== undefined) fu.timezone = input.timezone;
      if (input.status !== undefined) {
        fu.status = input.status;
        fu.completedAt = input.status === 'completed' ? new Date().toISOString() : null;
      }
      if (input.notes !== undefined) fu.notes = input.notes.trim();
      fu.updatedAt = new Date().toISOString();
      return fu;
    });
  }

  async remove(workspaceId: string, actor: User, id: string) {
    await this.store.withTransaction((db) => {
      const idx = db.followUps.findIndex((f) => f.id === id && f.workspaceId === workspaceId);
      if (idx === -1) throw createAppError(404, 'NOT_FOUND', 'Follow-up not found.');
      const fu = db.followUps[idx];
      if (actor.role !== 'ADMIN' && fu.userId !== actor.id) {
        throw createAppError(404, 'NOT_FOUND', 'Follow-up not found.');
      }
      db.followUps.splice(idx, 1);
    });
    return { ok: true };
  }
}
