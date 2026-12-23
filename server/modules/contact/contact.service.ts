import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { Contact, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { isSafeHttpUrl, sanitizeCsvCell } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export async function importContactsRows(
  store: RinglyStore,
  workspaceId: string,
  actor: User,
  rows: Array<Record<string, string>>
) {
  return store.withTransaction((db) => {
    const ws = db.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    if (actor.role !== 'ADMIN' && !ws.settings.allowUsersCsvImport) {
      throw createAppError(403, 'CSV_IMPORT_DISABLED', 'CSV import is disabled for normal users by Admin policy.');
    }

    let inserted = 0;
    let duplicatesSkipped = 0;
    let suppressedFlagged = 0;
    const errors: Array<{ row: number; reason: string }> = [];
    const existingE164 = new Set(db.contacts.filter((c) => c.workspaceId === workspaceId).map((c) => c.phoneE164));
    const suppressedSet = new Set(
      db.suppressionEntries.filter((s) => s.workspaceId === workspaceId && s.active).map((s) => s.phoneE164)
    );
    const nowIso = new Date().toISOString();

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

      const category = row.category
        ? db.categories.find((c) => c.workspaceId === workspaceId && c.name.toLowerCase() === row.category.toLowerCase())
        : undefined;

      db.contacts.unshift({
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
        sharedNotes: row.notes
          ? [{ id: `note_${crypto.randomUUID().slice(0, 6)}`, authorUserId: actor.id, authorName: actor.name, text: row.notes.trim(), createdAt: nowIso }]
          : [],
        lastContactedAt: null,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      inserted += 1;
    });

    appendAudit(db, {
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
  return store.withTransaction((db) => {
    const ws = db.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    if (actor.role !== 'ADMIN') {
      if (scope === 'all') {
        throw createAppError(403, 'EXPORT_ALL_FORBIDDEN', 'Normal users cannot export all workspace contacts.');
      }
      if (!ws.settings.allowUsersExportAssigned) {
        throw createAppError(403, 'EXPORT_ASSIGNED_DISABLED', 'Admin has disabled contact exports for normal users.');
      }
    }

    const contacts = db.contacts.filter(
      (c) => c.workspaceId === workspaceId && !c.archived && (scope === 'all' || c.assignedUserId === actor.id)
    );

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

    appendAudit(db, {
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
    const search = filters.q.toLowerCase();
    const snap = await this.store.getSnapshot();
    return snap.contacts.filter((c) => {
      if (c.workspaceId !== workspaceId || c.archived) return false;
      if (filters.categoryId && c.categoryId !== filters.categoryId) return false;
      if (filters.stage && c.stage !== filters.stage) return false;
      if (search) {
        return (
          c.name.toLowerCase().includes(search) ||
          c.company.toLowerCase().includes(search) ||
          c.phoneE164.includes(search) ||
          c.email.toLowerCase().includes(search)
        );
      }
      return true;
    });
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

    return this.store.withTransaction((db) => {
      const now = new Date().toISOString();
      const categoryNameSnapshot = input.categoryId
        ? db.categories.find((c) => c.id === input.categoryId && c.workspaceId === workspaceId)?.name ?? null
        : null;
      const cnt: Contact = {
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
        categoryNameSnapshot,
        stage: input.stage,
        assignedUserId: null,
        sharedNotes: input.note
          ? [{ id: `note_${crypto.randomUUID().slice(0, 6)}`, authorUserId: actor.id, authorName: actor.name, text: input.note.trim(), createdAt: now }]
          : [],
        lastContactedAt: null,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      db.contacts.unshift(cnt);
      broadcastDomainEvent({
        event: 'ContactCreated',
        workspaceId,
        publicToWorkspace: true,
        payload: { contact: cnt },
      });
      return cnt;
    });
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
    return this.store.withTransaction((db) => {
      const contact = db.contacts.find((c) => c.id === contactId && c.workspaceId === workspaceId);
      if (!contact) throw createAppError(404, 'CONTACT_NOT_FOUND', 'Contact not found.');

      if (input.assignedUserId !== undefined && actor.role !== 'ADMIN') {
        throw createAppError(403, 'ADMIN_REQUIRED', 'Only Admin can assign or reassign contacts.');
      }
      if (input.archived === true && actor.role !== 'ADMIN') {
        if (contact.assignedUserId && contact.assignedUserId !== actor.id) {
          throw createAppError(403, 'ARCHIVE_FORBIDDEN', 'You can only archive unassigned contacts or contacts assigned to you.');
        }
      }

      if (input.company !== undefined) contact.company = input.company.trim();
      if (input.name !== undefined) contact.name = input.name.trim();
      if (input.jobTitle !== undefined) contact.jobTitle = input.jobTitle.trim();
      if (input.stage !== undefined) contact.stage = input.stage;
      if (input.categoryId !== undefined) {
        contact.categoryId = input.categoryId;
        contact.categoryNameSnapshot = input.categoryId
          ? db.categories.find((c) => c.id === input.categoryId && c.workspaceId === workspaceId)?.name ?? null
          : null;
      }
      if (input.assignedUserId !== undefined) contact.assignedUserId = input.assignedUserId;
      if (input.archived !== undefined) contact.archived = input.archived;
      if (input.noteText) {
        contact.sharedNotes.unshift({
          id: `note_${crypto.randomUUID().slice(0, 6)}`,
          authorUserId: actor.id,
          authorName: actor.name,
          text: input.noteText.trim(),
          createdAt: new Date().toISOString(),
        });
      }
      contact.updatedAt = new Date().toISOString();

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
