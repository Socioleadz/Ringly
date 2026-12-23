/**
 * Safe, idempotent Neon PostgreSQL seed script for Ringly.
 *
 * Production mode (default):
 *   - Never overwrites existing workspaces, users, or data.
 *   - Only prints guidance to initialize via /setup when empty.
 *
 * Development mode (explicit opt-in: NODE_ENV !== 'production' && SEED_DEV_DATA=true):
 *   - Creates default categories & baseline workspace config ONLY if no workspace exists yet.
 *   - Uses operator-provided ADMIN_SEED_PASSWORD (never hardcoded passwords).
 */
import crypto from 'crypto';
import { validateStartupEnv } from '../server/config/env.ts';
import {
  createDefaultProviderConnections,
  createDefaultRecordingPolicies,
  defaultWorkspaceSettings,
  disconnectDatabase,
  store,
  verifyDatabaseConnection,
} from '../server/database/index.ts';
import { hashPassword } from '../server/utils/crypto.ts';

async function main() {
  validateStartupEnv();
  await verifyDatabaseConnection();

  const isProd = process.env.NODE_ENV === 'production';
  const allowDevSeed = !isProd && process.env.SEED_DEV_DATA === 'true';

  const snap = await store.getSnapshot();
  if (snap.workspaces.length > 0) {
    console.log('[seed] Database already initialized. Skipping seed to preserve existing data.');
    return;
  }

  if (isProd || !allowDevSeed) {
    console.log('[seed] No data seeded. Visit /setup to initialize the single-company admin account safely.');
    console.log('[seed] (For local development only, run with SEED_DEV_DATA=true ADMIN_SEED_EMAIL=... ADMIN_SEED_PASSWORD=...)');
    return;
  }

  const email = (process.env.ADMIN_SEED_EMAIL || 'admin@example.local').toLowerCase().trim();
  const rawPassword = process.env.ADMIN_SEED_PASSWORD;
  if (!rawPassword || rawPassword.length < 8) {
    throw new Error('Set ADMIN_SEED_PASSWORD (min 8 chars) when running dev seed.');
  }

  await store.withTransaction((db) => {
    const now = new Date().toISOString();
    const wsId = `ws_${crypto.randomUUID().slice(0, 8)}`;
    const adminId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const settings = defaultWorkspaceSettings();
    settings.incomingFallbackUserId = adminId;

    db.workspaces.push({
      id: wsId,
      name: process.env.COMPANY_SEED_NAME || 'Development Company',
      type: 'COMPANY',
      ownerUserId: adminId,
      outboundSuspended: false,
      outboundSuspendedReason: null,
      settings,
      companyProfile: {
        name: process.env.COMPANY_SEED_NAME || 'Development Company',
        address: '',
        email,
        phone: '',
        website: '',
        logoUrl: '',
        updatedAt: now,
        updatedByUserId: adminId,
      },
      createdAt: now,
      updatedAt: now,
    });

    db.users.push({
      id: adminId,
      workspaceId: wsId,
      email,
      name: 'Initial Admin',
      jobTitle: 'Administrator',
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      passwordHash: hashPassword(rawPassword),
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
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    db.providerConnections.push(...createDefaultProviderConnections(wsId));
    db.recordingPolicies.push(...createDefaultRecordingPolicies(wsId));
    console.log(`[seed] Created development workspace "${wsId}" with admin "${email}".`);
  });
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
