import crypto from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { asJson, mapAuditLogRow, type PrismaTx } from '../database/mappers.ts';
import type { AuditLog, User } from '../database/types.ts';

type AuditDb = PrismaClient | PrismaTx;

export async function createAuditLog(
  db: AuditDb,
  input: {
    workspaceId: string;
    actor: Pick<User, 'id' | 'name' | 'role'> | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    metadata?: AuditLog['metadata'];
    requestContext?: string;
  }
): Promise<AuditLog> {
  const row = await db.auditLog.create({
    data: {
      id: `aud_${crypto.randomUUID().slice(0, 10)}`,
      workspaceId: input.workspaceId,
      actorUserId: input.actor?.id ?? null,
      actorName: input.actor?.name ?? 'System',
      actorRole: input.actor?.role ?? 'SYSTEM',
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      metadataJson: asJson(input.metadata ?? {}),
      requestContext: input.requestContext ?? 'api',
      createdAt: new Date(),
    },
  });
  return mapAuditLogRow(row);
}
