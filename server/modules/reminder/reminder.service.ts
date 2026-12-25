import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { mapReminderRow } from '../../database/mappers.ts';
import type { Reminder, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAndEmitNotification } from '../../utils/notifications.ts';

export async function runDueRemindersJob(store: RinglyStore): Promise<number> {
  const now = new Date();
  const dueReminders = await store.prisma.reminder.findMany({
    where: {
      status: 'pending',
      notifiedAt: null,
      dueAt: { lte: now },
    },
  });

  let notified = 0;
  for (const rem of dueReminders) {
    await store.prisma.reminder.update({
      where: { id: rem.id },
      data: { notifiedAt: now, updatedAt: now },
    });
    // Strictly owner-only notification (never broadcast to workspace or Admin)
    const res = await createAndEmitNotification(store.prisma, {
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
  return notified;
}

export class ReminderService {
  constructor(private readonly store: RinglyStore) {}

  async list(workspaceId: string, ownerUserId: string) {
    const rows = await this.store.prisma.reminder.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { dueAt: 'asc' },
    });
    return rows.map(mapReminderRow);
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
    const contact = input.contactId
      ? await this.store.prisma.contact.findFirst({
          where: { id: input.contactId, workspaceId, archived: false },
          select: { id: true, name: true },
        })
      : null;

    const now = new Date();
    const row = await this.store.prisma.reminder.create({
      data: {
        id: `rem_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        ownerUserId: owner.id,
        title: input.title.trim(),
        notes: input.notes.trim(),
        type: input.type,
        dueAt: new Date(input.dueAt),
        timezone: input.timezone || owner.timezone || 'UTC',
        status: 'pending',
        contactId: contact?.id ?? null,
        contactNameSnapshot: contact?.name ?? null,
        completedAt: null,
        notifiedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    });
    return mapReminderRow(row);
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
    // Strictly owner-only: NEVER bypass for Admin
    const existing = await this.store.prisma.reminder.findFirst({
      where: { id, workspaceId, ownerUserId },
    });
    if (!existing) throw createAppError(404, 'REMINDER_NOT_FOUND', 'Reminder not found.');

    const data: Record<string, unknown> = { updatedAt: new Date() };
    if (input.title !== undefined) data.title = input.title.trim();
    if (input.notes !== undefined) data.notes = input.notes.trim();
    if (input.type !== undefined) data.type = input.type;
    if (input.timezone !== undefined) data.timezone = input.timezone;
    if (input.dueAt !== undefined) {
      data.dueAt = new Date(input.dueAt);
      data.notifiedAt = null;
    }
    if (input.status !== undefined) {
      data.status = input.status;
      data.completedAt = input.status === 'completed' ? new Date() : null;
    }
    if (input.contactId !== undefined) {
      if (input.contactId === null) {
        data.contactId = null;
        data.contactNameSnapshot = null;
      } else {
        const c = await this.store.prisma.contact.findFirst({
          where: { id: input.contactId, workspaceId },
          select: { id: true, name: true },
        });
        data.contactId = c?.id ?? null;
        data.contactNameSnapshot = c?.name ?? null;
      }
    }

    const row = await this.store.prisma.reminder.update({
      where: { id: existing.id },
      data,
    });
    return mapReminderRow(row);
  }

  async remove(workspaceId: string, ownerUserId: string, id: string) {
    const existing = await this.store.prisma.reminder.findFirst({
      where: { id, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!existing) throw createAppError(404, 'REMINDER_NOT_FOUND', 'Reminder not found.');

    await this.store.prisma.reminder.delete({ where: { id: existing.id } });
    return { ok: true };
  }
}
