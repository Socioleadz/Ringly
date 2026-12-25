import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { mapUserRow } from '../server/database/mappers.ts';
import type { User } from '../server/database/types.ts';

type Row = Record<string, any>;

type UniqueSpec = string | string[];

interface TableConfig {
  idPrefix: string;
  uniques?: UniqueSpec[];
  defaults?: () => Row;
}

const TABLES: Record<string, TableConfig> = {
  workspace: {
    idPrefix: 'ws',
    defaults: () => ({
      ownerUserId: null,
      outboundSuspended: false,
      outboundSuspendedReason: null,
      companyProfileJson: null,
    }),
  },
  user: {
    idPrefix: 'usr',
    uniques: ['email'],
    defaults: () => ({
      jobTitle: '',
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: false,
      sessionVersion: 1,
      themePreference: 'system',
      timezone: 'UTC',
      defaultCallerIdId: null,
      dailyTarget: 30,
      dailyMeetingTarget: 3,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      recoveryCodeHashes: [],
      notificationsEnabled: true,
      deletedAt: null,
    }),
  },
  invitation: {
    idPrefix: 'inv',
    uniques: ['tokenHash'],
    defaults: () => ({
      role: 'USER',
      deliveryMode: 'manual_link',
      deliveryStatus: 'pending',
      lastError: null,
      usedAt: null,
    }),
  },
  refreshToken: {
    idPrefix: 'rt',
    uniques: ['tokenHash'],
    defaults: () => ({ revokedAt: null }),
  },
  passwordResetToken: {
    idPrefix: 'prt',
    uniques: ['tokenHash'],
    defaults: () => ({ mode: 'manual_link', createdByUserId: null, usedAt: null }),
  },
  category: {
    idPrefix: 'cat',
    uniques: [['workspaceId', 'name']],
    defaults: () => ({ description: '', archived: false }),
  },
  contact: {
    idPrefix: 'cnt',
    defaults: () => ({
      company: '',
      jobTitle: '',
      mobileRaw: '',
      mobileE164: null,
      additionalNumbers: [],
      email: '',
      city: '',
      state: '',
      country: 'US',
      timezone: 'UTC',
      website: '',
      linkedinUrl: '',
      categoryId: null,
      categoryNameSnapshot: null,
      stage: 'New',
      assignedUserId: null,
      sharedNotesJson: [],
      lastContactedAt: null,
      archived: false,
    }),
  },
  providerConnection: {
    idPrefix: 'prov',
    uniques: [['workspaceId', 'providerId']],
    defaults: () => ({
      mode: 'live',
      enabled: true,
      status: 'unconfigured',
      encryptedCredentials: null,
      credentialFieldsConfigured: [],
      answerUrlPath: null,
      voiceCapabilitiesJson: null,
      providerSpendCapUsd: null,
      geoPermissionsConfigured: [],
      lastVerifiedAt: null,
      lastError: null,
    }),
  },
  callerIdNumber: {
    idPrefix: 'cid',
    uniques: [['workspaceId', 'phoneE164']],
    defaults: () => ({
      numberType: 'local',
      providerNumberSid: null,
      webhookConfigured: false,
      voiceCapabilitiesJson: null,
      inboundCapable: true,
      outboundCapable: true,
      approvedForOutbound: false,
      approvedByUserId: null,
      approvedAt: null,
      status: 'pending_approval',
      isSharedPool: true,
      assignedUserIds: [],
      permittedCountries: [],
      providerPermittedCountries: [],
      rateVerified: true,
    }),
  },
  suppressionEntry: {
    idPrefix: 'sup',
    defaults: () => ({
      note: '',
      addedByName: '',
      externalLegalBlock: false,
      active: true,
      removedByUserId: null,
      removedReason: null,
      removedAt: null,
    }),
  },
  recordingPolicy: {
    idPrefix: 'pol',
    uniques: [['workspaceId', 'jurisdiction']],
    defaults: () => ({
      version: 1,
      consentMethod: 'disabled',
      announcementText: '',
      enabled: false,
      legalApprovalNote: '',
    }),
  },
  reservation: {
    idPrefix: 'res',
    defaults: () => ({
      providerConnectionId: '',
      contactId: null,
      state: 'reserved',
      actualCostUsd: null,
      providerCallId: null,
      callId: null,
      initiatingAt: null,
      activatedAt: null,
      releasedAt: null,
      releaseReason: null,
    }),
  },
  call: {
    idPrefix: 'call',
    defaults: () => ({
      reservationId: null,
      userName: '',
      userNameSnapshot: null,
      contactId: null,
      contactName: '',
      contactNameSnapshot: null,
      companyName: '',
      companyNameSnapshot: null,
      categoryId: null,
      categoryNameSnapshot: null,
      providerConnectionId: '',
      providerCallId: null,
      statusHistoryJson: [],
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      outcome: null,
      privateNotes: '',
      estimatedRatePerMinuteUsd: 0,
      heldAmountUsd: 0,
      actualCostUsd: null,
      billedReconciled: false,
      consentJson: null,
      recordingJson: null,
      callbackRoutingReason: null,
      deletedAt: null,
    }),
  },
  voicemail: {
    idPrefix: 'vm',
    defaults: () => ({
      contactId: null,
      contactName: null,
      routedUserId: null,
      routingReason: '',
      durationSeconds: 0,
      transcript: '',
      listened: false,
    }),
  },
  webhookEvent: {
    idPrefix: 'wh',
    uniques: ['providerEventId'],
    defaults: () => ({
      direction: null,
      contentType: null,
      deduplicated: false,
      applied: false,
      rejectedReason: null,
      callId: null,
      reservationId: null,
    }),
  },
  followUp: {
    idPrefix: 'fu',
    defaults: () => ({
      ownerNameSnapshot: null,
      contactId: null,
      contactName: null,
      companyName: null,
      phoneE164: null,
      callId: null,
      categoryId: null,
      categoryNameSnapshot: null,
      outcomeTrigger: null,
      timezone: 'UTC',
      status: 'pending',
      notes: '',
      completedAt: null,
    }),
  },
  reminder: {
    idPrefix: 'rem',
    defaults: () => ({
      notes: '',
      type: 'personal_followup',
      timezone: 'UTC',
      status: 'pending',
      contactId: null,
      contactNameSnapshot: null,
      completedAt: null,
      notifiedAt: null,
    }),
  },
  callScript: {
    idPrefix: 'scr',
    defaults: () => ({
      ownerUserId: null,
      categoryId: null,
      sections: [],
      objections: [],
      closing: '',
      archived: false,
    }),
  },
  target: {
    idPrefix: 'tgt',
    defaults: () => ({
      userId: null,
      period: 'daily',
      meetingTarget: 0,
    }),
  },
  notification: {
    idPrefix: 'ntf',
    defaults: () => ({
      severity: 'info',
      resourceType: null,
      resourceId: null,
      dedupeKey: null,
      read: false,
    }),
  },
  auditLog: {
    idPrefix: 'aud',
    defaults: () => ({
      actorUserId: null,
      resourceId: null,
      metadataJson: {},
      requestContext: 'api',
    }),
  },
  jobRun: {
    idPrefix: 'job',
    defaults: () => ({
      processedCount: 0,
      detail: '',
    }),
  },
  recordingAudioSegment: {
    idPrefix: 'raud',
    uniques: [['callId', 'filename']],
    defaults: () => ({}),
  },
};

function isJsonNullSentinel(v: unknown): boolean {
  return v === Prisma.JsonNull || v === Prisma.DbNull;
}

function cloneValue<T>(v: T): T {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) return new Date(v.getTime()) as unknown as T;
  if (v instanceof Uint8Array) return new Uint8Array(v) as unknown as T;
  if (Buffer.isBuffer(v)) return Buffer.from(v) as unknown as T;
  if (Array.isArray(v)) return v.map((item) => cloneValue(item)) as unknown as T;
  if (typeof v === 'object') {
    const out: Row = {};
    for (const [k, val] of Object.entries(v as Row)) {
      out[k] = cloneValue(val);
    }
    return out as T;
  }
  return v;
}

function comparable(v: unknown): number | string | boolean | null | undefined {
  if (v instanceof Date) return v.getTime();
  if (v === null || v === undefined) return v;
  if (typeof v === 'object' && typeof (v as { toNumber?: () => number }).toNumber === 'function') {
    return (v as { toNumber: () => number }).toNumber();
  }
  return v as string | number | boolean;
}

function normalizeInputValue(v: unknown): unknown {
  if (isJsonNullSentinel(v)) return null;
  if (v instanceof Uint8Array && !Buffer.isBuffer(v)) return new Uint8Array(v);
  return cloneValue(v);
}

function matchCondition(actual: unknown, cond: unknown): boolean {
  if (cond === undefined) return true;
  if (cond === null) return actual === null || actual === undefined;
  if (cond instanceof Date) {
    return comparable(actual) === cond.getTime();
  }
  if (typeof cond !== 'object' || Array.isArray(cond)) {
    return comparable(actual) === comparable(cond);
  }

  const op = cond as Row;
  const insensitive = op.mode === 'insensitive';

  if ('equals' in op) {
    if (op.equals === null) return actual === null || actual === undefined;
    if (insensitive && typeof actual === 'string' && typeof op.equals === 'string') {
      if (actual.toLowerCase() !== op.equals.toLowerCase()) return false;
    } else if (comparable(actual) !== comparable(op.equals)) {
      return false;
    }
  }
  if ('not' in op) {
    if (matchCondition(actual, op.not)) return false;
  }
  if ('in' in op && Array.isArray(op.in)) {
    const actualCmp = comparable(actual);
    const matched = op.in.some((item: unknown) =>
      insensitive && typeof actual === 'string' && typeof item === 'string'
        ? actual.toLowerCase() === item.toLowerCase()
        : comparable(item) === actualCmp
    );
    if (!matched) return false;
  }
  if ('notIn' in op && Array.isArray(op.notIn)) {
    const actualCmp = comparable(actual);
    const matched = op.notIn.some((item: unknown) => comparable(item) === actualCmp);
    if (matched) return false;
  }
  if ('contains' in op) {
    if (typeof actual !== 'string' || typeof op.contains !== 'string') return false;
    const ok = insensitive
      ? actual.toLowerCase().includes(op.contains.toLowerCase())
      : actual.includes(op.contains);
    if (!ok) return false;
  }
  if ('startsWith' in op) {
    if (typeof actual !== 'string' || typeof op.startsWith !== 'string') return false;
    const ok = insensitive
      ? actual.toLowerCase().startsWith(op.startsWith.toLowerCase())
      : actual.startsWith(op.startsWith);
    if (!ok) return false;
  }
  if ('endsWith' in op) {
    if (typeof actual !== 'string' || typeof op.endsWith !== 'string') return false;
    const ok = insensitive
      ? actual.toLowerCase().endsWith(op.endsWith.toLowerCase())
      : actual.endsWith(op.endsWith);
    if (!ok) return false;
  }
  if ('has' in op) {
    if (!Array.isArray(actual) || !actual.includes(op.has)) return false;
  }
  if ('gt' in op) {
    const a = comparable(actual);
    const b = comparable(op.gt);
    if (a === null || a === undefined || b === null || b === undefined || !(a > b)) return false;
  }
  if ('gte' in op) {
    const a = comparable(actual);
    const b = comparable(op.gte);
    if (a === null || a === undefined || b === null || b === undefined || !(a >= b)) return false;
  }
  if ('lt' in op) {
    const a = comparable(actual);
    const b = comparable(op.lt);
    if (a === null || a === undefined || b === null || b === undefined || !(a < b)) return false;
  }
  if ('lte' in op) {
    const a = comparable(actual);
    const b = comparable(op.lte);
    if (a === null || a === undefined || b === null || b === undefined || !(a <= b)) return false;
  }

  return true;
}

function expandWhere(where: Row | undefined): Row {
  if (!where) return {};
  return where;
}

function matchesWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  for (const [key, val] of Object.entries(expandWhere(where))) {
    if (val === undefined) continue;
    if (key === 'OR' && Array.isArray(val)) {
      if (!val.some((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === 'AND') {
      const clauses = Array.isArray(val) ? val : [val];
      if (!clauses.every((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === 'NOT') {
      const clauses = Array.isArray(val) ? val : [val];
      if (clauses.some((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    // Compound unique key object e.g. workspaceId_phoneE164: { workspaceId, phoneE164 }
    if (
      key.includes('_') &&
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      !(val instanceof Date) &&
      !(key in row)
    ) {
      if (!matchesWhere(row, val as Row)) return false;
      continue;
    }
    if (!matchCondition(row[key], val)) return false;
  }
  return true;
}

function compareValues(a: unknown, b: unknown): number {
  const ca = comparable(a);
  const cb = comparable(b);
  if (ca === cb) return 0;
  if (ca === null || ca === undefined) return 1;
  if (cb === null || cb === undefined) return -1;
  if (ca < cb) return -1;
  if (ca > cb) return 1;
  return 0;
}

function applyOrderBy(rows: Row[], orderBy: Row | Row[] | undefined): Row[] {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      for (const [field, dir] of Object.entries(spec)) {
        const cmp = compareValues(a[field], b[field]);
        if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

function applySelect(row: Row, select: Row | undefined): Row {
  if (!select) return cloneValue(row);
  const out: Row = {};
  for (const [k, v] of Object.entries(select)) {
    if (v === true) out[k] = cloneValue(row[k]);
  }
  return out;
}

function makePrismaError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

/**
 * TEST-ONLY Prisma-compatible in-memory double of PgRinglyStore for isolated
 * unit tests in tests/.
 * NEVER import this module from server/ or src/. Zero disk persistence.
 * Serializes concurrent locked transactions per lockKey using a FIFO promise queue
 * mirroring PostgreSQL's pg_advisory_xact_lock(hashtext(lockKey)).
 */
export class TestInMemoryStore {
  private tables = new Map<string, Row[]>();
  private lockQueues = new Map<string, Promise<unknown>>();
  private txLock = Promise.resolve();
  readonly prisma: Record<string, any>;

  constructor() {
    for (const name of Object.keys(TABLES)) {
      this.tables.set(name, []);
    }
    this.prisma = this.buildClientProxy();
  }

  private getRows(tableName: string): Row[] {
    let rows = this.tables.get(tableName);
    if (!rows) {
      rows = [];
      this.tables.set(tableName, rows);
    }
    return rows;
  }

  private assertUniques(tableName: string, row: Row, ignoreId?: string): void {
    const cfg = TABLES[tableName];
    if (!cfg?.uniques) return;
    const rows = this.getRows(tableName);
    for (const spec of cfg.uniques) {
      const fields = Array.isArray(spec) ? spec : [spec];
      const conflict = rows.find((existing) => {
        if (ignoreId && existing.id === ignoreId) return false;
        return fields.every((f) => comparable(existing[f]) === comparable(row[f]));
      });
      if (conflict) {
        throw makePrismaError(
          'P2002',
          `Unique constraint failed on ${tableName}(${fields.join(', ')})`
        );
      }
    }
  }

  private buildRow(tableName: string, data: Row): Row {
    const cfg = TABLES[tableName];
    const now = new Date();
    const defaults = cfg.defaults ? cfg.defaults() : {};
    const row: Row = {
      id: `${cfg.idPrefix}_${crypto.randomUUID().slice(0, 8)}`,
      ...defaults,
    };
    if (
      tableName !== 'target' &&
      tableName !== 'webhookEvent' &&
      tableName !== 'jobRun' &&
      tableName !== 'recordingPolicy' &&
      !('createdAt' in data)
    ) {
      row.createdAt = now;
    }
    if (tableName === 'webhookEvent' && !('receivedAt' in data)) row.receivedAt = now;
    if (tableName === 'jobRun' && !('ranAt' in data)) row.ranAt = now;
    if (
      [
        'workspace',
        'user',
        'category',
        'contact',
        'providerConnection',
        'callerIdNumber',
        'recordingPolicy',
        'reservation',
        'call',
        'followUp',
        'reminder',
        'callScript',
        'target',
      ].includes(tableName) &&
      !('updatedAt' in data)
    ) {
      row.updatedAt = now;
    }
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      row[k] = normalizeInputValue(v);
    }
    return row;
  }

  private applyPatch(tableName: string, target: Row, data: Row): void {
    const next = cloneValue(target);
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (
        v !== null &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        !(v instanceof Date) &&
        !(v instanceof Uint8Array) &&
        !isJsonNullSentinel(v) &&
        ('increment' in v || 'decrement' in v || 'set' in v)
      ) {
        const op = v as Row;
        if ('increment' in op) next[k] = Number(next[k] ?? 0) + Number(op.increment);
        else if ('decrement' in op) next[k] = Number(next[k] ?? 0) - Number(op.decrement);
        else if ('set' in op) next[k] = normalizeInputValue(op.set);
      } else {
        next[k] = normalizeInputValue(v);
      }
    }
    if (
      [
        'workspace',
        'user',
        'category',
        'contact',
        'providerConnection',
        'callerIdNumber',
        'recordingPolicy',
        'reservation',
        'call',
        'followUp',
        'reminder',
        'callScript',
        'target',
      ].includes(tableName) &&
      !('updatedAt' in data)
    ) {
      next.updatedAt = new Date();
    }
    this.assertUniques(tableName, next, target.id);
    Object.assign(target, next);
  }

  private buildDelegate(tableName: string) {
    return {
      findUnique: async (args: { where: Row; select?: Row }) => {
        const found = this.getRows(tableName).find((r) => matchesWhere(r, args.where));
        return found ? applySelect(found, args.select) : null;
      },
      findFirst: async (args?: { where?: Row; orderBy?: Row | Row[]; select?: Row }) => {
        let rows = this.getRows(tableName).filter((r) => matchesWhere(r, args?.where));
        rows = applyOrderBy(rows, args?.orderBy);
        return rows[0] ? applySelect(rows[0], args?.select) : null;
      },
      findMany: async (args?: {
        where?: Row;
        orderBy?: Row | Row[];
        skip?: number;
        take?: number;
        select?: Row;
      }) => {
        let rows = this.getRows(tableName).filter((r) => matchesWhere(r, args?.where));
        rows = applyOrderBy(rows, args?.orderBy);
        if (args?.skip) rows = rows.slice(args.skip);
        if (typeof args?.take === 'number') rows = rows.slice(0, args.take);
        return rows.map((r) => applySelect(r, args?.select));
      },
      count: async (args?: { where?: Row }) => {
        return this.getRows(tableName).filter((r) => matchesWhere(r, args?.where)).length;
      },
      create: async (args: { data: Row; select?: Row }) => {
        const row = this.buildRow(tableName, args.data);
        this.assertUniques(tableName, row);
        this.getRows(tableName).push(row);
        return applySelect(row, args.select);
      },
      createMany: async (args: { data: Row[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of args.data) {
          const row = this.buildRow(tableName, item);
          try {
            this.assertUniques(tableName, row);
            this.getRows(tableName).push(row);
            count++;
          } catch (err) {
            if (!args.skipDuplicates) throw err;
          }
        }
        return { count };
      },
      update: async (args: { where: Row; data: Row; select?: Row }) => {
        const target = this.getRows(tableName).find((r) => matchesWhere(r, args.where));
        if (!target) throw makePrismaError('P2025', `Record not found in ${tableName}`);
        this.applyPatch(tableName, target, args.data);
        return applySelect(target, args.select);
      },
      updateMany: async (args: { where?: Row; data: Row }) => {
        let count = 0;
        for (const row of this.getRows(tableName)) {
          if (matchesWhere(row, args.where)) {
            this.applyPatch(tableName, row, args.data);
            count++;
          }
        }
        return { count };
      },
      delete: async (args: { where: Row; select?: Row }) => {
        const rows = this.getRows(tableName);
        const idx = rows.findIndex((r) => matchesWhere(r, args.where));
        if (idx === -1) throw makePrismaError('P2025', `Record not found in ${tableName}`);
        const [removed] = rows.splice(idx, 1);
        return applySelect(removed, args.select);
      },
      deleteMany: async (args?: { where?: Row }) => {
        const rows = this.getRows(tableName);
        const kept = rows.filter((r) => !matchesWhere(r, args?.where));
        const count = rows.length - kept.length;
        this.tables.set(tableName, kept);
        return { count };
      },
      upsert: async (args: { where: Row; create: Row; update: Row; select?: Row }) => {
        const existing = this.getRows(tableName).find((r) => matchesWhere(r, args.where));
        if (existing) {
          this.applyPatch(tableName, existing, args.update);
          return applySelect(existing, args.select);
        }
        const row = this.buildRow(tableName, args.create);
        this.assertUniques(tableName, row);
        this.getRows(tableName).push(row);
        return applySelect(row, args.select);
      },
    };
  }

  private buildClientProxy(): Record<string, any> {
    const client: Record<string, any> = {};
    for (const tableName of Object.keys(TABLES)) {
      client[tableName] = this.buildDelegate(tableName);
    }
    client.$executeRaw = async () => 0;
    client.$queryRaw = async () => [];
    client.$transaction = async <T>(fn: (tx: any) => Promise<T>) => this.withDbTransaction(fn);
    return client;
  }

  private backupTables(): Map<string, Row[]> {
    const copy = new Map<string, Row[]>();
    for (const [k, rows] of this.tables.entries()) {
      copy.set(k, cloneValue(rows));
    }
    return copy;
  }

  private restoreTables(backup: Map<string, Row[]>): void {
    this.tables = backup;
  }

  async withDbTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const backup = this.backupTables();
      try {
        return await fn(this.prisma);
      } catch (err) {
        this.restoreTables(backup);
        throw err;
      }
    };
    const next = this.txLock.then(run, run);
    this.txLock = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async withWorkspaceLock<T>(lockKey: string, fn: (tx: any) => Promise<T>): Promise<T> {
    const prev = this.lockQueues.get(lockKey) ?? Promise.resolve();
    const run = async (): Promise<T> => this.withDbTransaction(fn);
    const next = prev.then(run, run);
    this.lockQueues.set(
      lockKey,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }

  async findActiveUserById(userId: string, workspaceId: string): Promise<User | null> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, workspaceId, status: 'ACTIVE', deletedAt: null },
    });
    return row ? mapUserRow(row) : null;
  }

  async saveRecordingAudioSegment(input: {
    workspaceId: string;
    callId: string;
    filename: string;
    mimeType: string;
    data: Buffer;
  }): Promise<void> {
    await this.prisma.recordingAudioSegment.upsert({
      where: { callId_filename: { callId: input.callId, filename: input.filename } },
      create: {
        id: `raud_${crypto.randomUUID().slice(0, 12)}`,
        workspaceId: input.workspaceId,
        callId: input.callId,
        filename: input.filename,
        mimeType: input.mimeType,
        sizeBytes: input.data.length,
        data: new Uint8Array(input.data),
      },
      update: {
        mimeType: input.mimeType,
        sizeBytes: input.data.length,
        data: new Uint8Array(input.data),
      },
    });
  }

  async getRecordingAudioSegment(
    callId: string,
    filename: string
  ): Promise<{ data: Buffer; mimeType: string } | null> {
    const row = await this.prisma.recordingAudioSegment.findUnique({
      where: { callId_filename: { callId, filename } },
    });
    if (!row) return null;
    return { data: Buffer.from(row.data), mimeType: row.mimeType };
  }

  async deleteRecordingAudioSegment(callId: string, filename: string): Promise<void> {
    await this.prisma.recordingAudioSegment.deleteMany({
      where: { callId, filename },
    });
  }
}
