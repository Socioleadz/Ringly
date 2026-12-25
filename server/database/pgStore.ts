import crypto from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { getPrisma } from './prisma.ts';
import { mapUserRow, type PrismaTx } from './mappers.ts';
import type { User } from './types.ts';
import { logger } from '../utils/logger.ts';

/**
 * Direct Neon PostgreSQL store backed by Prisma.
 * - ZERO full-database snapshots.
 * - ZERO structuredClone() or diffing across tables.
 * - ZERO local disk persistence or in-memory cross-request caches.
 * - Uses targeted Prisma queries and scoped PostgreSQL transactions.
 */
export class PgRinglyStore {
  get prisma(): PrismaClient {
    return getPrisma();
  }

  /**
   * Executes targeted multi-step mutations inside an atomic PostgreSQL transaction.
   * Loads only the rows the caller explicitly queries.
   */
  async withDbTransaction<T>(
    fn: (tx: PrismaTx) => Promise<T>,
    options: { maxWait?: number; timeout?: number } = {}
  ): Promise<T> {
    const prisma = getPrisma();
    try {
      return await prisma.$transaction(fn, {
        maxWait: options.maxWait ?? 10_000,
        timeout: options.timeout ?? 25_000,
      });
    } catch (err) {
      logger.error('PostgreSQL transaction failed and was rolled back', {
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Executes a concurrency-critical mutation inside an atomic PostgreSQL transaction
   * protected by a workspace-scoped transaction advisory lock (e.g., call-line reservation,
   * spending-cap holds, single-company registration, last-admin protection).
   * Unrelated workspaces and non-locking CRUD endpoints never block each other.
   */
  async withWorkspaceLock<T>(
    lockKey: string,
    fn: (tx: PrismaTx) => Promise<T>,
    options: { maxWait?: number; timeout?: number } = {}
  ): Promise<T> {
    const prisma = getPrisma();
    try {
      return await prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
          return fn(tx);
        },
        {
          maxWait: options.maxWait ?? 10_000,
          timeout: options.timeout ?? 25_000,
        }
      );
    } catch (err) {
      logger.error('PostgreSQL locked transaction failed and was rolled back', {
        lockKey,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Fast direct single-row lookup for active authenticated user (auth middleware & Socket.IO).
   */
  async findActiveUserById(userId: string, workspaceId: string): Promise<User | null> {
    const prisma = getPrisma();
    const row = await prisma.user.findFirst({
      where: {
        id: userId,
        workspaceId,
        status: 'ACTIVE',
        deletedAt: null,
      },
    });
    return row ? mapUserRow(row) : null;
  }

  /**
   * Persists a recorded audio segment binary strictly in PostgreSQL BYTEA (zero local disk files).
   */
  async saveRecordingAudioSegment(input: {
    workspaceId: string;
    callId: string;
    filename: string;
    mimeType: string;
    data: Buffer;
  }): Promise<void> {
    const prisma = getPrisma();
    await prisma.recordingAudioSegment.upsert({
      where: {
        callId_filename: {
          callId: input.callId,
          filename: input.filename,
        },
      },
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

  /**
   * Retrieves a recorded audio segment binary strictly from PostgreSQL BYTEA.
   */
  async getRecordingAudioSegment(
    callId: string,
    filename: string
  ): Promise<{ data: Buffer; mimeType: string } | null> {
    const prisma = getPrisma();
    const row = await prisma.recordingAudioSegment.findUnique({
      where: {
        callId_filename: { callId, filename },
      },
    });
    if (!row) return null;
    return {
      data: Buffer.from(row.data),
      mimeType: row.mimeType,
    };
  }

  /**
   * Removes a recorded audio segment binary from PostgreSQL BYTEA (e.g., rollback cleanup).
   */
  async deleteRecordingAudioSegment(callId: string, filename: string): Promise<void> {
    const prisma = getPrisma();
    await prisma.recordingAudioSegment.deleteMany({
      where: { callId, filename },
    });
  }
}

export type RinglyStore = PgRinglyStore;
export const store = new PgRinglyStore();
