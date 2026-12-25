import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateStartupEnv } from '../server/config/env.ts';
import type { RinglyStore } from '../server/database/index.ts';
import { PgRinglyStore } from '../server/database/pgStore.ts';
import { createAuthMiddleware } from '../server/middleware/auth.middleware.ts';
import { errorHandler } from '../server/middleware/error.middleware.ts';
import { authorizeAndReserveCall, initiateCallFromReservation } from '../server/modules/call/call.service.ts';
import { healthService } from '../server/modules/health/health.service.ts';
import { RecordingService } from '../server/modules/recording/recording.service.ts';
import { signJwt, getJwtSecret } from '../server/utils/crypto.ts';
import { createTestWorkspace } from './helpers.ts';
import { TestInMemoryStore } from './inMemoryStore.ts';

function createMockRes() {
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getJson: () => jsonBody as { error?: { code?: string; message?: string } },
  };
}

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

describe('Strict Neon PostgreSQL Production-Readiness Verification', () => {
  describe('1. Migration 0004 safety (static check)', () => {
    it('contains zero destructive SQL and safe defaults on all NOT NULL additions', () => {
      const sql = fs.readFileSync(
        path.resolve('prisma/migrations/0004_strict_postgres_storage/migration.sql'),
        'utf8'
      );
      expect(sql).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE|DELETE\s+FROM|ALTER\s+COLUMN\s+\S+\s+TYPE|SET\s+NOT\s+NULL)\b/i);
      const addCols = [...sql.matchAll(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+"[^"]+"\s+([^,\n;]+)/gi)];
      expect(addCols.length).toBeGreaterThan(0);
      for (const [, spec] of addCols) {
        if (/NOT\s+NULL/i.test(spec)) {
          expect(spec).toMatch(/DEFAULT/i);
        }
      }
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS "RecordingAudioSegment"/);
      expect(sql).toMatch(/"data"\s+BYTEA\s+NOT\s+NULL/);
    });
  });

  describe('2. Recording audio storage (BYTEA lifecycle, stream & cleanup)', () => {
    it('uploads, retrieves exact bytes, rejects unauthorized reads, detects missing rows, and cleans up on metadata failure', async () => {
      const rawStore = new TestInMemoryStore();
      const store = rawStore as unknown as RinglyStore;
      const { workspace, users } = await createTestWorkspace(rawStore, 'Audio Test Org');
      const rep1 = users[1];
      const rep2 = users[2];
      const callerIds = await rawStore.prisma.callerIdNumber.findMany({
        where: { workspaceId: workspace.id },
      });

      const auth = await authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+15125550114',
      });
      const init = await initiateCallFromReservation(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        reservationId: auth.reservation.id,
        recordingRequested: true,
        consentDecision: 'granted',
        webhookBaseUrl: 'https://test.ringly.local',
      });

      const service = new RecordingService(store);
      const payload = Buffer.from('WEBM_TEST_AUDIO_BYTES_1234567890_ABCDEF');

      // Upload succeeds and stores exact bytes via store.saveRecordingAudioSegment
      const uploaded = await service.uploadSegment({
        workspaceId: workspace.id,
        user: rep1,
        callId: init.call.id,
        buffer: payload,
        rawMime: 'audio/webm',
        durationSecRaw: 7,
        finalizeStatus: true,
      });
      expect(uploaded.segment.sizeBytes).toBe(payload.length);

      // Owner gets exact bytes via signed playback grant
      const grant = await service.issuePlaybackGrant(workspace.id, rep1, init.call.id);
      const streamed = await service.resolveStream({
        callId: init.call.id,
        grantToken: grant.signedPlaybackToken,
        bearerToken: '',
        segmentIndex: 0,
      });
      expect(streamed.buffer.equals(payload)).toBe(true);
      expect(streamed.contentType).toBe('audio/webm');

      // Unrelated rep cannot access grant or stream
      const rep2Bearer = signJwt({ sub: rep2.id, wid: workspace.id, sv: rep2.sessionVersion }, getJwtSecret(), 60);
      await expect(service.issuePlaybackGrant(workspace.id, rep2, init.call.id)).rejects.toThrow(/not found/i);
      await expect(
        service.resolveStream({
          callId: init.call.id,
          grantToken: '',
          bearerToken: rep2Bearer,
          segmentIndex: 0,
        })
      ).rejects.toThrow(/not found/i);

      // Missing BYTEA row throws loudly (404 RECORDING_SEGMENT_MISSING) instead of silently synthesizing audio
      await rawStore.deleteRecordingAudioSegment(init.call.id, uploaded.segment.filename);
      await expect(
        service.resolveStream({
          callId: init.call.id,
          grantToken: grant.signedPlaybackToken,
          bearerToken: '',
          segmentIndex: 0,
        })
      ).rejects.toMatchObject({ statusCode: 404, code: 'RECORDING_SEGMENT_MISSING' });

      // Compensating cleanup removes newly stored BYTEA row if metadata commit fails
      const deleteSpy = vi.spyOn(rawStore, 'deleteRecordingAudioSegment');
      vi.spyOn(rawStore, 'withDbTransaction').mockRejectedValueOnce(new Error('Simulated DB write outage'));
      await expect(
        service.uploadSegment({
          workspaceId: workspace.id,
          user: rep1,
          callId: init.call.id,
          buffer: Buffer.from('ORPHAN_CLEANUP_AUDIO_BYTES_987654321'),
          rawMime: 'audio/webm',
          durationSecRaw: 3,
          finalizeStatus: false,
        })
      ).rejects.toThrow(/Simulated DB write outage/);
      expect(deleteSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Database outage & fail-fast handling', () => {
    it('fails fast on missing/invalid DATABASE_URL and weak prod/staging secrets', () => {
      delete process.env.DATABASE_URL;
      delete process.env.DIRECT_URL;
      expect(() => validateStartupEnv()).toThrow(/DATABASE_URL is missing/i);

      process.env.DATABASE_URL = 'http://not-postgres.example.com';
      expect(() => validateStartupEnv()).toThrow(/DATABASE_URL is invalid/i);

      process.env.DATABASE_URL = 'postgresql://user:pass@ep-test.neon.tech/neondb?sslmode=require';
      process.env.NODE_ENV = 'production';
      delete process.env.ENCRYPTION_KEY;
      delete process.env.JWT_ACCESS_SECRET;
      delete process.env.JWT_REFRESH_SECRET;
      expect(() => validateStartupEnv()).toThrow(/Missing or too-short required secrets/i);
    });

    it('maps PostgreSQL outage and constraint errors cleanly to 503/409/404', () => {
      const outageCases: Array<Error & { code?: string }> = [
        Object.assign(new Error("Can't reach database server"), { code: 'P1001' }),
        Object.assign(new Error('Timed out'), { code: 'P1002' }),
        Object.assign(new Error('Server has closed the connection'), { code: 'P1017' }),
        Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
        Object.assign(new Error('Init failed'), { name: 'PrismaClientInitializationError' }),
        new Error('Connection terminated unexpectedly'),
      ];

      for (const err of outageCases) {
        const mock = createMockRes();
        errorHandler(err, { method: 'POST', path: '/api/calls/authorize' } as Request, mock.res, (() => {}) as NextFunction);
        expect(mock.getStatus()).toBe(503);
        expect(mock.getJson().error?.code).toBe('DATABASE_UNAVAILABLE');
      }

      const dup = createMockRes();
      errorHandler(
        Object.assign(new Error('Unique violation'), { code: 'P2002' }),
        { method: 'POST', path: '/api/contacts' } as Request,
        dup.res,
        (() => {}) as NextFunction
      );
      expect(dup.getStatus()).toBe(409);

      const fk = createMockRes();
      errorHandler(
        Object.assign(new Error('FK violation'), { code: 'P2003' }),
        { method: 'DELETE', path: '/api/categories/x' } as Request,
        fk.res,
        (() => {}) as NextFunction
      );
      expect(fk.getStatus()).toBe(409);

      const missing = createMockRes();
      errorHandler(
        Object.assign(new Error('Record not found'), { code: 'P2025' }),
        { method: 'PATCH', path: '/api/contacts/missing' } as Request,
        missing.res,
        (() => {}) as NextFunction
      );
      expect(missing.getStatus()).toBe(404);
    });

    it('returns HTTP 503 on /api/health and /api/health/ready when PostgreSQL is unavailable', async () => {
      delete process.env.DATABASE_URL;
      const health = await healthService.getHealth();
      const ready = await healthService.getReadiness();
      expect(health.statusCode).toBe(503);
      expect(health.body.status).toBe('unavailable');
      expect(health.body.database.connected).toBe(false);
      expect(ready.statusCode).toBe(503);
      expect(ready.body.ready).toBe(false);
      expect(ready.body.database).toBe('unavailable');
    });

    it('rejects transactions and forwards auth DB errors loudly when PostgreSQL is unavailable', async () => {
      delete process.env.DATABASE_URL;
      const pgStore = new PgRinglyStore();
      await expect(pgStore.withDbTransaction(async () => 'should-not-commit')).rejects.toThrow(/DATABASE_URL/i);

      const token = signJwt({ sub: 'usr_1', wid: 'ws_1', sv: 1 }, getJwtSecret(), 60);
      const { requireAuth } = createAuthMiddleware(pgStore);
      const nextSpy = vi.fn();
      const mock = createMockRes();
      await requireAuth(
        { headers: { authorization: `Bearer ${token}` } } as Request,
        mock.res,
        nextSpy as unknown as NextFunction
      );
      expect(nextSpy).toHaveBeenCalledTimes(1);
      expect(nextSpy.mock.calls[0][0]).toBeInstanceOf(Error);
    });
  });

  describe('4. PWA service-worker caching safety', () => {
    it('enforces NetworkOnly for /api/, /socket.io/, and .zip and disables dev SW caching', () => {
      const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
      expect(viteCfg).toMatch(/cleanupOutdatedCaches:\s*true/);
      expect(viteCfg).toMatch(/globIgnores:\s*\[\s*'\*\*\/\*\.zip'\s*\]/);
      expect(viteCfg).toMatch(/navigateFallbackDenylist:.*\\\/api\\\/.*\\\/socket\\\.io\\\//);
      expect(viteCfg).toMatch(/url\.pathname\.startsWith\('\/api\/'\)[\s\S]*?handler:\s*'NetworkOnly'/);
      expect(viteCfg).toMatch(/url\.pathname\.startsWith\('\/socket\.io\/'\)[\s\S]*?handler:\s*'NetworkOnly'/);
      expect(viteCfg).toMatch(/devOptions:\s*\{\s*enabled:\s*false/);
    });
  });
});
