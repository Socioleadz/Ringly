import { createEmptyDb } from '../server/database/defaults.ts';
import type { RinglyDatabase, User } from '../server/database/types.ts';

/**
 * TEST-ONLY in-memory double of PgRinglyStore for isolated unit tests in tests/.
 * NEVER import this module from server/ or src/. Zero disk persistence.
 * Serializes concurrent transactions via a FIFO promise queue to mirror
 * PostgreSQL's pg_advisory_xact_lock mutual exclusion.
 */
export class TestInMemoryStore {
  private data: RinglyDatabase = createEmptyDb();
  private txQueue: Promise<unknown> = Promise.resolve();
  private audioSegments = new Map<string, { data: Buffer; mimeType: string }>();

  get snapshot(): RinglyDatabase {
    return structuredClone(this.data);
  }

  async getSnapshot(): Promise<RinglyDatabase> {
    return structuredClone(this.data);
  }

  async withTransaction<T>(fn: (db: RinglyDatabase) => Promise<T> | T): Promise<T> {
    const run = async (): Promise<T> => {
      const working = structuredClone(this.data);
      const result = await fn(working);
      this.data = working;
      return result;
    };
    const next = this.txQueue.then(run, run);
    this.txQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async findActiveUserById(userId: string, workspaceId: string): Promise<User | null> {
    const found = this.data.users.find(
      (u) => u.id === userId && u.workspaceId === workspaceId && u.status === 'ACTIVE' && !u.deletedAt
    );
    return found ? structuredClone(found) : null;
  }

  async saveRecordingAudioSegment(input: {
    workspaceId: string;
    callId: string;
    filename: string;
    mimeType: string;
    data: Buffer;
  }): Promise<void> {
    this.audioSegments.set(`${input.callId}:${input.filename}`, {
      data: Buffer.from(input.data),
      mimeType: input.mimeType,
    });
  }

  async getRecordingAudioSegment(
    callId: string,
    filename: string
  ): Promise<{ data: Buffer; mimeType: string } | null> {
    const found = this.audioSegments.get(`${callId}:${filename}`);
    return found ? { data: Buffer.from(found.data), mimeType: found.mimeType } : null;
  }

  async deleteRecordingAudioSegment(callId: string, filename: string): Promise<void> {
    this.audioSegments.delete(`${callId}:${filename}`);
  }
}
