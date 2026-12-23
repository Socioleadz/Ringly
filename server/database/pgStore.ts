import crypto from 'crypto';
import { getPrisma } from './prisma.ts';
import { loadDatabaseFromTx, mapUserRow, persistDatabaseDiffToTx } from './mappers.ts';
import type { RinglyDatabase, User } from './types.ts';
import { logger } from '../utils/logger.ts';

// Advisory transaction lock key ensuring global mutual exclusion across multiple Node instances
// for concurrent call reservations, caller-ID locks, and spending-cap holds.
const RINGLY_TX_LOCK_KEY = 739104281;

/**
 * Strict Neon PostgreSQL-backed store.
 * - ZERO local disk persistence (no JSON files, no .data/ directory).
 * - ZERO in-memory cache across requests.
 * - ZERO silent fallbacks: any database failure rolls back the transaction and throws loudly.
 */
export class PgRinglyStore {
  /**
   * Executes a multi-step business mutation inside an atomic PostgreSQL transaction
   * protected by a transaction-scoped advisory lock.
   */
  async withTransaction<T>(fn: (db: RinglyDatabase) => Promise<T> | T): Promise<T> {
    const prisma = getPrisma();
    try {
      return await prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${RINGLY_TX_LOCK_KEY})`;
          const working = await loadDatabaseFromTx(tx);
          const before = structuredClone(working);
          const result = await fn(working);
          await persistDatabaseDiffToTx(tx, before, working);
          return result;
        },
        {
          maxWait: 10_000,
          timeout: 25_000,
        }
      );
    } catch (err) {
      logger.error('PostgreSQL transaction failed and was rolled back', {
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Reads a fresh snapshot directly from Neon PostgreSQL (never cached in memory).
   */
  async getSnapshot(): Promise<RinglyDatabase> {
    const prisma = getPrisma();
    return prisma.$transaction((tx) => loadDatabaseFromTx(tx));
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
