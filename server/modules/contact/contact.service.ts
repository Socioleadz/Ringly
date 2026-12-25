import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { asJson, mapContactRow, mapWorkspaceRow } from '../../database/mappers.ts';
import type { Contact, ContactNote, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { isSafeHttpUrl, sanitizeCsvCell } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export async function importContactsRows(
  store: RinglyStore,
  workspaceId: string,
  actor: User,
  rows: Array<Record<string, string>>
) {
  return store.withDbTransaction(async (tx) => {
    const wsRow = await tx.workspace.findUnique({ where: { id: workspaceId } });
    if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const ws = mapWorkspaceRow(wsRow);
    if (actor.role !== 'ADMIN' && !ws.settings.allowUsersCsvImport) {
      throw createAppError(403, 'CSV_IMPORT_DISABLED', 'CSV import is disabled for normal users by Admin policy.');
    }

    const [existingContacts, suppressedEntries, categories] = await Promise.all([
      tx.contact.findMany({ where: { workspaceId }, select: { phoneE164: true } }),
      tx.suppressionEntry.findMany({ where: { workspaceId, active: true }, select: { phoneE164: true } }),
      tx.category.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
    ]);

    const existingE164 = new Set(existingContacts.map((c) => c.phoneE164));
    const suppressedSet = new Set(suppressedEntries.map((s) => s.phoneE164));
    const categoryByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));

    let inserted = 0;
    let duplicatesSkipped = 0;
    let suppressedFlagged = 0;
    const errors: Array<{ row: number; reason: string }> = [];
    const now = new Date();
    const nowIso = now.toISOString();
    const toInsert: Array<{
      id: string;
      workspaceId: string;
      company: string;
      name: string;
      jobTitle: string;
      phoneRaw: string;
      phoneE164: string;
      mobileRaw: string;
      mobileE164: null;
      additionalNumbers: string[];
      email: string;
      city: string;
      state: string;
      country: string;
      timezone: string;
      website: string;
      linkedinUrl: string;
      categoryId: string | null;
      categoryNameSnapshot: string | null;
      stage: string;
      assignedUserId: null;
      sharedNotesJson: ReturnType<typeof asJson>;
      lastContactedAt: null;
      archived: boolean;
      createdAt: Date;
      updatedAt: Date;
    }> = [];

    rows.forEach((row, index) => {
      const name = (row.name || '').trim();
      const phoneRaw = (row.phone || '').trim();
      if (!name || !phoneRaw) {
        errors.push({ row: index + 1, reason: 'Missing required name or phone column.' });
        return;
      }
      const norm = normalizePhoneE164(phoneRaw, (row.country || 'US').toUpperCase());
      if (!norm.valid) {
        errors.push({ row: index + 1, reason: norm.error || 'Invalid phone number.' });
        return;
      }
      if (suppressedSet.has(norm.e164)) suppressedFlagged += 1;
      if (existingE164.has(norm.e164)) {
        duplicatesSkipped += 1;
        return;
      }
      existingE164.add(norm.e164);

      const category = row.category ? categoryByName.get(row.category.toLowerCase()) : undefined;
      const notes: ContactNote[] = row.notes
        ? [{ id: `note_${crypto.randomUUID().slice(0, 6)}`, authorUserId: actor.id, authorName: actor.name, text: row.notes.trim(), createdAt: nowIso }]
        : [];

      toInsert.push({
        id: `cnt_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        company: (row.company || '').trim(),
        name,
        jobTitle: (row.jobTitle || '').trim(),
        phoneRaw,
        phoneE164: norm.e164,
        mobileRaw: '',
        mobileE164: null,
        additionalNumbers: [],
        email: (row.email || '').trim(),
        city: (row.city || '').trim(),
        state: (row.state || '').trim(),
        country: norm.country || (row.country || 'US').toUpperCase(),
        timezone: norm.timezone,
        website: (row.website || '').trim(),
        linkedinUrl: (row.linkedinUrl || '').trim(),
        categoryId: category?.id ?? null,
        categoryNameSnapshot: category?.name ?? null,
        stage: 'New',
        assignedUserId: null,
        sharedNotesJson: asJson(notes),
        lastContactedAt: null,
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
      inserted += 1;
    });

    if (toInsert.length > 0) {
      await tx.contact.createMany({ data: toInsert });
    }

    await createAuditLog(tx, {
      workspaceId,
      actor,
      action: 'contacts.csv_imported',
      resourceType: 'contact',
      resourceId: null,
      metadata: { inserted, duplicatesSkipped, suppressedFlagged, errorCount: errors.length },
    });

    broadcastDomainEvent({
      event: 'ContactCreated',
      workspaceId,
      publicToWorkspace: true,
      payload: { inserted },
    });

    return { inserted, duplicatesSkipped, suppressedFlagged, errors };
  });
}

export async function exportContactsCsv(
  store: RinglyStore,
  workspaceId: string,
  actor: User,
  scope: 'all' | 'assigned'
): Promise<string> {
  return store.withDbTransaction(async (tx) => {
    const wsRow = await tx.workspace.findUnique({ where: { id: workspaceId } });
    if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const ws = mapWorkspaceRow(wsRow);

    if (actor.role !== 'ADMIN') {
      if (scope === 'all') {
        throw createAppError(403, 'EXPORT_ALL_FORBIDDEN', 'Normal users cannot export all workspace contacts.');
      }
      if (!ws.settings.allowUsersExportAssigned) {
        throw createAppError(403, 'EXPORT_ASSIGNED_DISABLED', 'Admin has disabled contact exports for normal users.');
      }
    }

    const contactRows = await tx.contact.findMany({
      where: {
        workspaceId,
        archived: false,
        ...(scope === 'all' ? {} : { assignedUserId: actor.id }),
      },
      orderBy: { createdAt: 'desc' },
    });
    const contacts = contactRows.map(mapContactRow);

    const header = [
      'Company',
      'Name',
      'Job Title',
      'Phone (E.164)',
      'Email',
      'City',
      'State',
      'Country',
      'Stage',
      'Last Contacted',
      'Shared Notes',
    ];
    const lines = [header.map(sanitizeCsvCell).join(',')];
    for (const c of contacts) {
      lines.push(
        [
          c.company,
          c.name,
          c.jobTitle,
          c.phoneE164,
          c.email,
          c.city,
          c.state,
          c.country,
          c.stage,
          c.lastContactedAt ?? '',
          c.sharedNotes.map((n) => n.text).join(' | '),
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }

    await createAuditLog(tx, {
      workspaceId,
      actor,
      action: 'contacts.csv_exported',
      resourceType: 'contact',
      resourceId: null,
      metadata: { scope, recordCount: contacts.length },
    });

    return lines.join('\r\n');
  });
}

export class ContactService {
  constructor(private readonly store: RinglyStore) {}

  async list(workspaceId: string, filters: { q: string; categoryId: string; stage: string }) {
    const search = filters.q.trim();
    const rows = await this.store.prisma.contact.findMany({
      where: {
        workspaceId,
        archived: false,
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.stage ? { stage: filters.stage } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { company: { contains: search, mode: 'insensitive' } },
                { phoneE164: { contains: search } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapContactRow);
  }

  async create(
    workspaceId: string,
    actor: User,
    input: {
      company: string;
      name: string;
      jobTitle: string;
      phone: string;
      mobile: string;
      email: string;
      city: string;
      state: string;
      country: string;
      website: string;
      linkedinUrl: string;
      categoryId: string | null;
      stage: Contact['stage'];
      note: string;
    }
  ) {
    if (input.website && !isSafeHttpUrl(input.website)) {
      throw createAppError(400, 'INVALID_URL', 'Website URL must use http:// or https://');
    }
    if (input.linkedinUrl && !isSafeHttpUrl(input.linkedinUrl)) {
      throw createAppError(400, 'INVALID_URL', 'LinkedIn URL must use http:// or https://');
    }
    const norm = normalizePhoneE164(input.phone, input.country);
    if (!norm.valid) throw createAppError(400, 'INVALID_PHONE', norm.error || 'Invalid phone number.');

    const catRow = input.categoryId
      ? await this.store.prisma.category.findFirst({
          where: { id: input.categoryId, workspaceId },
          select: { name: true },
        })
      : null;

    const now = new Date();
    const notes: ContactNote[] = input.note
      ? [{ id: `note_${crypto.randomUUID().slice(0, 6)}`, authorUserId: actor.id, authorName: actor.name, text: input.note.trim(), createdAt: now.toISOString() }]
      : [];

    const row = await this.store.prisma.contact.create({
      data: {
        id: `cnt_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        company: input.company.trim(),
        name: input.name.trim(),
        jobTitle: input.jobTitle.trim(),
        phoneRaw: input.phone.trim(),
        phoneE164: norm.e164,
        mobileRaw: input.mobile,
        mobileE164: input.mobile ? normalizePhoneE164(input.mobile, input.country).e164 || null : null,
        additionalNumbers: [],
        email: input.email.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        country: norm.country || input.country.toUpperCase(),
        timezone: norm.timezone,
        website: input.website.trim(),
        linkedinUrl: input.linkedinUrl.trim(),
        categoryId: input.categoryId,
        categoryNameSnapshot: catRow?.name ?? null,
        stage: input.stage,
        assignedUserId: null,
        sharedNotesJson: asJson(notes),
        lastContactedAt: null,
        archived: false,
        createdAt: now,
        updatedAt: now,
      },
    });
    const cnt = mapContactRow(row);
    broadcastDomainEvent({
      event: 'ContactCreated',
      workspaceId,
      publicToWorkspace: true,
      payload: { contact: cnt },
    });
    return cnt;
  }

  async update(
    workspaceId: string,
    actor: User,
    contactId: string,
    input: {
      company?: string;
      name?: string;
      jobTitle?: string;
      stage?: Contact['stage'];
      categoryId?: string | null;
      assignedUserId?: string | null;
      noteText?: string;
      archived?: boolean;
    }
  ) {
    return this.store.withDbTransaction(async (tx) => {
      const existingRow = await tx.contact.findFirst({
        where: { id: contactId, workspaceId },
      });
      if (!existingRow) throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found.');

      if (input.assignedUserId !== undefined && actor.role !== 'ADMIN') {
        throw createAppError(403, 'ADMIN_REQUIRED', 'Only Admin can assign or reassign contacts.');
      }
      if (input.archived === true && actor.role !== 'ADMIN') {
        if (existingRow.assignedUserId && existingRow.assignedUserId !== actor.id) {
          throw createAppError(
            403,
            'ARCHIVE_FORBIDDEN',
            'You can only archive unassigned contacts or contacts assigned to you.'
          );
        }
      }

      const data: Record<string, unknown> = { updatedAt: new Date() };
      if (input.company !== undefined) data.company = input.company.trim();
      if (input.name !== undefined) data.name = input.name.trim();
      if (input.jobTitle !== undefined) data.jobTitle = input.jobTitle.trim();
      if (input.stage !== undefined) data.stage = input.stage;
      if (input.categoryId !== undefined) {
        data.categoryId = input.categoryId;
        const catRow = input.categoryId
          ? await tx.category.findFirst({
              where: { id: input.categoryId, workspaceId },
              select: { name: true },
            })
          : null;
        data.categoryNameSnapshot = catRow?.name ?? null;
      }
      if (input.assignedUserId !== undefined) data.assignedUserId = input.assignedUserId;
      if (input.archived !== undefined) data.archived = input.archived;
      if (input.noteText) {
        const currentNotes = Array.isArray(existingRow.sharedNotesJson)
          ? ([...(existingRow.sharedNotesJson as unknown as ContactNote[])])
          : [];
        currentNotes.unshift({
          id: `note_${crypto.randomUUID().slice(0, 6)}`,
          authorUserId: actor.id,
          authorName: actor.name,
          text: input.noteText.trim(),
          createdAt: new Date().toISOString(),
        });
        data.sharedNotesJson = asJson(currentNotes);
      }

      const contact = mapContactRow(
        await tx.contact.update({
          where: { id: existingRow.id },
          data,
        })
      );

      broadcastDomainEvent({
        event: input.archived ? 'ContactArchived' : 'ContactUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { contact },
      });
      return contact;
    });
  }

  importCsv(workspaceId: string, actor: User, rows: Array<Record<string, string>>) {
    return importContactsRows(this.store, workspaceId, actor, rows);
  }

  exportCsv(workspaceId: string, actor: User, scope: 'all' | 'assigned') {
    return exportContactsCsv(this.store, workspaceId, actor, scope);
  }
}
