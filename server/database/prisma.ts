import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { env } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

let poolInstance: Pool | null = null;
let prismaInstance: PrismaClient | null = null;

function requireDatabaseUrl(): string {
  const url = env.databaseUrl;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not configured. Refusing to initialize database client without Neon PostgreSQL.'
    );
  }
  return url;
}

export function getPool(): Pool {
  if (!poolInstance) {
    const connectionString = requireDatabaseUrl();
    poolInstance = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    poolInstance.on('error', (err) => {
      logger.error('PostgreSQL pool background error', { error: err.message });
    });
  }
  return poolInstance;
}

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    const adapter = new PrismaPg(getPool());
    prismaInstance = new PrismaClient({
      adapter,
      log: env.isProduction ? ['error'] : ['warn', 'error'],
    });
  }
  return prismaInstance;
}

const REQUIRED_TABLES = [
  'Workspace',
  'User',
  'Invitation',
  'RefreshToken',
  'PasswordResetToken',
  'Category',
  'Contact',
  'ProviderConnection',
  'CallerIdNumber',
  'SuppressionEntry',
  'RecordingPolicy',
  'Reservation',
  'Call',
  'Voicemail',
  'FollowUp',
  'Reminder',
  'CallScript',
  'Target',
  'Notification',
  'AuditLog',
  'WebhookEvent',
  'RecordingAudioSegment',
  'JobRun',
];

/**
 * Verifies live connectivity to Neon PostgreSQL and confirms all required migrations are applied.
 * Throws loudly on any failure so startup aborts before the server accepts traffic.
 */
export async function verifyDatabaseConnection(): Promise<{ latencyMs: number; tableCount: number }> {
  const started = Date.now();
  const prisma = getPrisma();

  await prisma.$queryRaw`SELECT 1`;

  const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
  `;
  const existing = new Set(rows.map((r) => r.table_name));
  const missing = REQUIRED_TABLES.filter((t) => !existing.has(t));
  if (missing.length > 0) {
    throw new Error(
      `Database schema is incomplete. Missing table(s): ${missing.join(', ')}. Run "npx prisma migrate deploy" against Neon before starting the server.`
    );
  }

  return { latencyMs: Date.now() - started, tableCount: existing.size };
}

/**
 * Lightweight PostgreSQL readiness ping for /api/health and /api/health/ready.
 * Never throws — returns explicit connectivity state for monitoring and load balancers.
 */
export async function pingDatabase(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const started = Date.now();
  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('Database health ping failed', { error: message });
    return { ok: false, latencyMs: Date.now() - started, error: 'Database unavailable' };
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
