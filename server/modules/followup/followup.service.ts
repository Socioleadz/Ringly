import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { mapFollowUpRow } from '../../database/mappers.ts';
import type { FollowUp, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { createAndEmitNotification } from '../../utils/notifications.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export async function runOverdueFollowUpJob(store: RinglyStore): Promise<number> {
  const now = new Date();
  const overdue = await store.prisma.followUp.findMany({
    where: {
      status: 'pending',
      dueAt: { lt: now },
    },
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      contactName: true,
      title: true,
    },
  });

  let alerted = 0;
  for (const fu of overdue) {
    const res = await createAndEmitNotification(store.prisma, {
      workspaceId: fu.workspaceId,
      userId: fu.userId,
      event: 'FollowUpDue',
      title: `Overdue follow-up: ${fu.contactName || 'Contact'}`,
      message: fu.title,
      severity: 'warning',
      resourceType: 'follow_up',
      resourceId: fu.id,
      dedupeKey: `overdue-${fu.id}`,
    });
    if (res) alerted += 1;
  }
  return alerted;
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
    const contact = input.contactId
      ? await this.store.prisma.contact.findFirst({
          where: { id: input.contactId, workspaceId, archived: false },
        })
      : null;
    if (input.contactId && !contact) {
      throw createAppError(404, 'CONTACT_NOT_FOUND', 'Selected contact not found.');
    }

    const rawPhone = contact?.phoneE164 || input.phone.trim();
    let phoneE164 = rawPhone;
    if (!contact && rawPhone) {
      const norm = normalizePhoneE164(rawPhone, 'US');
      if (norm.valid) phoneE164 = norm.e164;
    }

    const catRow = contact?.categoryId
      ? await this.store.prisma.category.findUnique({
          where: { id: contact.categoryId },
          select: { name: true },
        })
      : null;
    const catSnapshot = catRow?.name ?? contact?.categoryNameSnapshot ?? null;
    const now = new Date();

    const row = await this.store.prisma.followUp.create({
      data: {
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
        dueAt: new Date(input.dueAt),
        timezone: input.timezone || actor.timezone || 'UTC',
        status: 'pending',
        notes: input.notes.trim(),
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    });
    const created = mapFollowUpRow(row);
    broadcastDomainEvent({
      event: 'FollowUpCreated',
      workspaceId,
      userId: actor.id,
      payload: { followUp: created },
    });
    return created;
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
    const existing = await this.store.prisma.followUp.findFirst({
      where: { id, workspaceId },
    });
    if (!existing || (actor.role !== 'ADMIN' && existing.userId !== actor.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Follow-up not found.');
    }

    const data: Record<string, unknown> = { updatedAt: new Date() };
    if (input.title !== undefined) data.title = input.title.trim();
    if (input.contactId !== undefined) {
      if (input.contactId === null) {
        data.contactId = null;
      } else {
        const c = await this.store.prisma.contact.findFirst({
          where: { id: input.contactId, workspaceId },
        });
        if (!c) throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found.');
        const catRow = c.categoryId
          ? await this.store.prisma.category.findUnique({ where: { id: c.categoryId }, select: { name: true } })
          : null;
        data.contactId = c.id;
        data.contactName = c.name;
        data.companyName = c.company;
        data.phoneE164 = c.phoneE164;
        data.categoryId = c.categoryId;
        data.categoryNameSnapshot = catRow?.name ?? c.categoryNameSnapshot ?? null;
      }
    }
    if (input.dueAt !== undefined) data.dueAt = new Date(input.dueAt);
    if (input.timezone !== undefined) data.timezone = input.timezone;
    if (input.status !== undefined) {
      data.status = input.status;
      data.completedAt = input.status === 'completed' ? new Date() : null;
    }
    if (input.notes !== undefined) data.notes = input.notes.trim();

    const row = await this.store.prisma.followUp.update({
      where: { id: existing.id },
      data,
    });
    return mapFollowUpRow(row);
  }

  async remove(workspaceId: string, actor: User, id: string) {
    const existing = await this.store.prisma.followUp.findFirst({
      where: { id, workspaceId },
      select: { id: true, userId: true },
    });
    if (!existing || (actor.role !== 'ADMIN' && existing.userId !== actor.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Follow-up not found.');
    }
    await this.store.prisma.followUp.delete({ where: { id: existing.id } });
    return { ok: true };
  }
}
