import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { Reminder, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { persistAndEmitNotification } from '../../utils/notifications.ts';

export async function runDueRemindersJob(store: RinglyStore): Promise<number> {
  return store.withTransaction((db) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let notified = 0;
    for (const rem of db.reminders || []) {
      if (rem.status === 'pending' && !rem.notifiedAt && new Date(rem.dueAt).getTime() <= nowMs) {
        rem.notifiedAt = nowIso;
        rem.updatedAt = nowIso;
        // Strictly owner-only notification (never broadcast to workspace or Admin)
        const res = persistAndEmitNotification(db, {
          workspaceId: rem.workspaceId,
          userId: rem.ownerUserId,
          event: 'ReminderDue',
          title: `Reminder due: ${rem.title}`,
          message: rem.notes || 'Personal reminder scheduled for now.',
          severity: 'warning',
          resourceType: 'reminder',
          resourceId: rem.id,
          dedupeKey: `reminder-due-${rem.id}`,
        });
        if (res) notified += 1;
      }
    }
    return notified;
  });
}

export class ReminderService {
  constructor(private readonly store: RinglyStore) {}

  async list(workspaceId: string, ownerUserId: string) {
    const snap = await this.store.getSnapshot();
    return (snap.reminders || [])
      .filter((r) => r.workspaceId === workspaceId && r.ownerUserId === ownerUserId)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  }

  async create(
    workspaceId: string,
    owner: User,
    input: {
      title: string;
      notes: string;
      type: Reminder['type'];
      dueAt: string;
      timezone?: string;
      contactId: string | null;
    }
  ) {
    return this.store.withTransaction((db) => {
      const contact = input.contactId
        ? db.contacts.find((c) => c.id === input.contactId && c.workspaceId === workspaceId && !c.archived)
        : undefined;
      const nowIso = new Date().toISOString();
      const rec: Reminder = {
        id: `rem_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        ownerUserId: owner.id,
        title: input.title.trim(),
        notes: input.notes.trim(),
        type: input.type,
        dueAt: new Date(input.dueAt).toISOString(),
        timezone: input.timezone || owner.timezone || 'UTC',
        status: 'pending',
        contactId: contact?.id ?? null,
        contactNameSnapshot: contact?.name ?? null,
        completedAt: null,
        notifiedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (!Array.isArray(db.reminders)) db.reminders = [];
      db.reminders.unshift(rec);
      return rec;
    });
  }

  async update(
    workspaceId: string,
    ownerUserId: string,
    id: string,
    input: {
      title?: string;
      notes?: string;
      type?: Reminder['type'];
      dueAt?: string;
      timezone?: string;
      status?: 'pending' | 'completed';
      contactId?: string | null;
    }
  ) {
    return this.store.withTransaction((db) => {
      // Strictly owner-only: NEVER bypass for Admin
      const rec = (db.reminders || []).find(
        (r) => r.id === id && r.workspaceId === workspaceId && r.ownerUserId === ownerUserId
      );
      if (!rec) throw createAppError(404, 'REMINDER_NOT_FOUND', 'Reminder not found.');
      if (input.title !== undefined) rec.title = input.title.trim();
      if (input.notes !== undefined) rec.notes = input.notes.trim();
      if (input.type !== undefined) rec.type = input.type;
      if (input.timezone !== undefined) rec.timezone = input.timezone;
      if (input.dueAt !== undefined) {
        rec.dueAt = new Date(input.dueAt).toISOString();
        rec.notifiedAt = null;
      }
      if (input.status !== undefined) {
        rec.status = input.status;
        rec.completedAt = input.status === 'completed' ? new Date().toISOString() : null;
      }
      if (input.contactId !== undefined) {
        if (input.contactId === null) {
          rec.contactId = null;
          rec.contactNameSnapshot = null;
        } else {
          const c = db.contacts.find((x) => x.id === input.contactId && x.workspaceId === workspaceId);
          rec.contactId = c?.id ?? null;
          rec.contactNameSnapshot = c?.name ?? null;
        }
      }
      rec.updatedAt = new Date().toISOString();
      return rec;
    });
  }

  async remove(workspaceId: string, ownerUserId: string, id: string) {
    await this.store.withTransaction((db) => {
      if (!Array.isArray(db.reminders)) db.reminders = [];
      const idx = db.reminders.findIndex(
        (r) => r.id === id && r.workspaceId === workspaceId && r.ownerUserId === ownerUserId
      );
      if (idx === -1) throw createAppError(404, 'REMINDER_NOT_FOUND', 'Reminder not found.');
      db.reminders.splice(idx, 1);
    });
    return { ok: true };
  }
}
