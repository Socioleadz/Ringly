import crypto from 'crypto';
import type { AuditLog, RinglyDatabase, User } from '../database/types.ts';

export function appendAudit(
  db: RinglyDatabase,
  input: {
    workspaceId: string;
    actor: Pick<User, 'id' | 'name' | 'role'> | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    metadata?: AuditLog['metadata'];
    requestContext?: string;
  }
): AuditLog {
  const entry: AuditLog = {
    id: `aud_${crypto.randomUUID().slice(0, 10)}`,
    workspaceId: input.workspaceId,
    actorUserId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? 'System',
    actorRole: input.actor?.role ?? 'SYSTEM',
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    metadata: input.metadata ?? {},
    requestContext: input.requestContext ?? 'api',
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 2500) db.auditLogs.length = 2500;
  return entry;
}
