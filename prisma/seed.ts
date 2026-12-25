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
import { asJson, asNullableJson, toDate, toDateOrNull } from '../server/database/mappers.ts';
import { hashPassword } from '../server/utils/crypto.ts';

async function main() {
  validateStartupEnv();
  await verifyDatabaseConnection();

  const isProd = process.env.NODE_ENV === 'production';
  const allowDevSeed = !isProd && process.env.SEED_DEV_DATA === 'true';

  const existingCount = await store.prisma.workspace.count();
  if (existingCount > 0) {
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

  await store.withWorkspaceLock('ringly:workspace_registration', async (tx) => {
    const countInTx = await tx.workspace.count();
    if (countInTx > 0) {
      console.log('[seed] Database already initialized. Skipping seed to preserve existing data.');
      return;
    }

    const now = new Date();
    const iso = now.toISOString();
    const wsId = `ws_${crypto.randomUUID().slice(0, 8)}`;
    const adminId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const companyName = process.env.COMPANY_SEED_NAME || 'Development Company';
    const settings = defaultWorkspaceSettings();
    settings.incomingFallbackUserId = adminId;

    await tx.workspace.create({
      data: {
        id: wsId,
        name: companyName,
        type: 'COMPANY',
        ownerUserId: adminId,
        outboundSuspended: false,
        outboundSuspendedReason: null,
        settingsJson: asJson(settings),
        companyProfileJson: asJson({
          name: companyName,
          address: '',
          email,
          phone: '',
          website: '',
          logoUrl: '',
          updatedAt: iso,
          updatedByUserId: adminId,
        }),
        createdAt: now,
        updatedAt: now,
      },
    });

    await tx.user.create({
      data: {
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
      },
    });

    const providers = createDefaultProviderConnections(wsId);
    await tx.providerConnection.createMany({
      data: providers.map((p) => ({
        id: p.id,
        workspaceId: p.workspaceId,
        providerId: p.providerId,
        displayName: p.displayName,
        mode: 'live',
        enabled: p.enabled,
        status: p.status,
        encryptedCredentials: p.encryptedCredentials,
        credentialFieldsConfigured: p.credentialFieldsConfigured,
        webhookUrlPath: p.webhookUrlPath,
        answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
        voiceCapabilitiesJson: asNullableJson(p.voiceCapabilitiesJson ?? null),
        providerSpendCapUsd: p.providerSpendCapUsd,
        geoPermissionsConfigured: p.geoPermissionsConfigured,
        lastVerifiedAt: toDateOrNull(p.lastVerifiedAt),
        lastError: p.lastError,
        createdAt: now,
        updatedAt: now,
      })),
    });

    const policies = createDefaultRecordingPolicies(wsId);
    await tx.recordingPolicy.createMany({
      data: policies.map((p) => ({
        ...p,
        updatedAt: toDate(p.updatedAt),
      })),
    });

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
