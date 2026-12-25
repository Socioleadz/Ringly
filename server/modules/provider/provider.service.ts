import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { asJson, asNullableJson, mapCallerIdRow, mapProviderConnectionRow } from '../../database/mappers.ts';
import type { CallerIdNumber, User } from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { decryptSecret, encryptSecret } from '../../utils/crypto.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

function safeDecryptCreds(encrypted: string | null): Record<string, string> {
  if (!encrypted) return {};
  try {
    return JSON.parse(decryptSecret(encrypted)) as Record<string, string>;
  } catch {
    return {};
  }
}

export class ProviderService {
  constructor(private readonly store: RinglyStore) {}

  async updateProvider(
    workspaceId: string,
    actor: User,
    id: string,
    input: {
      enabled?: boolean;
      credentials?: Record<string, string>;
      providerSpendCapUsd?: number | null;
      geoPermissionsConfigured?: string[];
    }
  ) {
    // Save merged encrypted credentials first; verify against the provider's live API before marking connected.
    const saved = await this.store.withDbTransaction(async (tx) => {
      const existingRow = await tx.providerConnection.findFirst({
        where: { id, workspaceId },
      });
      if (!existingRow) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

      const data: Record<string, unknown> = {
        mode: 'live',
        updatedAt: new Date(),
      };
      if (input.enabled !== undefined) data.enabled = input.enabled;
      if (input.providerSpendCapUsd !== undefined) data.providerSpendCapUsd = input.providerSpendCapUsd;
      if (input.geoPermissionsConfigured !== undefined) data.geoPermissionsConfigured = input.geoPermissionsConfigured;

      let mergedCreds: Record<string, string> | null = null;
      if (input.credentials && Object.keys(input.credentials).length > 0) {
        const existingCreds = safeDecryptCreds(existingRow.encryptedCredentials);
        mergedCreds = { ...existingCreds };
        for (const [k, v] of Object.entries(input.credentials)) {
          if (v && v.trim().length > 0) {
            mergedCreds[k] = v.trim();
          }
        }
        data.encryptedCredentials = encryptSecret(JSON.stringify(mergedCreds));
        data.credentialFieldsConfigured = Object.keys(mergedCreds).filter((k) => Boolean(mergedCreds![k]));
        // Do NOT blindly mark connected until live verification passes.
        data.status = 'unconfigured';
        data.lastError = null;
      }

      const conn = mapProviderConnectionRow(
        await tx.providerConnection.update({
          where: { id: existingRow.id },
          data,
        })
      );

      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'provider.updated',
        resourceType: 'provider',
        resourceId: conn.id,
        metadata: {
          providerId: conn.providerId,
          enabled: conn.enabled,
          mode: 'live',
          credentialsUpdated: Boolean(input.credentials),
        },
      });
      const { encryptedCredentials, ...safe } = conn;
      return {
        provider: {
          ...safe,
          hasCredentials: Boolean(encryptedCredentials),
          requiredCredentialFields: getProviderAdapter(conn.providerId).requiredCredentialFields,
        },
        mergedCreds,
      };
    });

    if (saved.mergedCreds) {
      const verify = await this.verifyProvider(workspaceId, actor, id);
      return verify.provider;
    }

    return saved.provider;
  }

  async verifyProvider(workspaceId: string, actor: User, id: string) {
    const connRow = await this.store.prisma.providerConnection.findFirst({
      where: { id, workspaceId },
    });
    if (!connRow) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

    const creds = safeDecryptCreds(connRow.encryptedCredentials);
    const adapter = getProviderAdapter(connRow.providerId);
    const result = await adapter.verifyCredentials(creds);

    const updated = await this.store.withDbTransaction(async (tx) => {
      const now = new Date();
      const target = mapProviderConnectionRow(
        await tx.providerConnection.update({
          where: { id: connRow.id },
          data: result.verified
            ? {
                mode: 'live',
                status: 'connected',
                lastVerifiedAt: now,
                lastError: null,
                ...(result.capabilitiesDetected
                  ? { voiceCapabilitiesJson: asJson(result.capabilitiesDetected) }
                  : {}),
                updatedAt: now,
              }
            : {
                mode: 'live',
                status: 'error',
                lastError: result.error || 'Provider credential verification failed.',
                updatedAt: now,
              },
        })
      );

      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: result.verified ? 'provider.verified' : 'provider.verification_failed',
        resourceType: 'provider',
        resourceId: target.id,
        metadata: {
          providerId: target.providerId,
          verified: result.verified,
          error: target.lastError,
        },
      });
      const { encryptedCredentials, ...safe } = target;
      return {
        ...safe,
        hasCredentials: Boolean(encryptedCredentials),
        requiredCredentialFields: adapter.requiredCredentialFields,
      };
    });

    return {
      provider: updated,
      verified: result.verified,
      accountLabel: result.accountLabel,
      capabilitiesDetected: result.capabilitiesDetected,
      error: result.error,
    };
  }

  async clearCredentials(workspaceId: string, actor: User, id: string) {
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.providerConnection.findFirst({
        where: { id, workspaceId },
        select: { id: true, providerId: true },
      });
      if (!existing) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

      const conn = mapProviderConnectionRow(
        await tx.providerConnection.update({
          where: { id: existing.id },
          data: {
            encryptedCredentials: null,
            credentialFieldsConfigured: [],
            status: 'unconfigured',
            lastVerifiedAt: null,
            lastError: null,
            voiceCapabilitiesJson: asNullableJson(null),
            updatedAt: new Date(),
          },
        })
      );
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'provider.credentials_cleared',
        resourceType: 'provider',
        resourceId: conn.id,
        metadata: { providerId: conn.providerId },
      });
      const { encryptedCredentials, ...safe } = conn;
      return {
        ...safe,
        hasCredentials: Boolean(encryptedCredentials),
        requiredCredentialFields: getProviderAdapter(conn.providerId).requiredCredentialFields,
      };
    });
  }

  async createCallerId(
    workspaceId: string,
    actor: User,
    input: {
      providerConnectionId: string;
      phone: string;
      label: string;
      numberType: CallerIdNumber['numberType'];
      providerNumberSid?: string;
      permittedCountries: string[];
      isSharedPool: boolean;
      assignedUserIds: string[];
      approvedForOutbound: boolean;
    }
  ) {
    const norm = normalizePhoneE164(input.phone, 'US');
    if (!norm.valid) throw createAppError(400, 'INVALID_PHONE', norm.error || 'Invalid caller ID.');

    return this.store.withDbTransaction(async (tx) => {
      const conn = await tx.providerConnection.findFirst({
        where: { id: input.providerConnectionId, workspaceId },
      });
      if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

      const now = new Date();
      const row = await tx.callerIdNumber.create({
        data: {
          id: `cid_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          providerConnectionId: conn.id,
          providerId: conn.providerId,
          phoneE164: norm.e164,
          label: input.label.trim(),
          country: norm.country || 'US',
          numberType: input.numberType,
          providerNumberSid: input.providerNumberSid ?? null,
          webhookConfigured: false,
          inboundCapable: true,
          outboundCapable: true,
          approvedForOutbound: input.approvedForOutbound,
          approvedByUserId: input.approvedForOutbound ? actor.id : null,
          approvedAt: input.approvedForOutbound ? now : null,
          status: input.approvedForOutbound ? 'active' : 'pending_approval',
          // Global phone number availability — no individual user assignments.
          assignedUserIds: [],
          isSharedPool: true,
          permittedCountries: input.permittedCountries,
          providerPermittedCountries: conn.geoPermissionsConfigured || [],
          rateVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      });
      const rec = mapCallerIdRow(row);
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'caller_id.registered',
        resourceType: 'caller_id',
        resourceId: rec.id,
        metadata: {
          phoneE164: rec.phoneE164,
          providerId: rec.providerId,
          permittedCountries: rec.permittedCountries,
        },
      });
      return rec;
    });
  }

  async updateCallerId(
    workspaceId: string,
    actor: User,
    id: string,
    input: {
      approvedForOutbound?: boolean;
      status?: CallerIdNumber['status'];
      providerNumberSid?: string | null;
      isSharedPool?: boolean;
      assignedUserIds?: string[];
      permittedCountries?: string[];
      providerPermittedCountries?: string[];
    }
  ) {
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.callerIdNumber.findFirst({
        where: { id, workspaceId },
      });
      if (!existing) throw createAppError(404, 'CALLER_ID_NOT_FOUND', 'Caller ID not found.');

      const now = new Date();
      const data: Record<string, unknown> = {
        // Keep numbers globally available across the workspace.
        isSharedPool: true,
        assignedUserIds: [],
        updatedAt: now,
      };
      if (input.approvedForOutbound !== undefined) {
        data.approvedForOutbound = input.approvedForOutbound;
        data.approvedByUserId = input.approvedForOutbound ? actor.id : null;
        data.approvedAt = input.approvedForOutbound ? now : null;
        data.status = input.approvedForOutbound ? 'active' : 'pending_approval';
      }
      if (input.status !== undefined) data.status = input.status;
      if (input.providerNumberSid !== undefined) data.providerNumberSid = input.providerNumberSid;
      if (input.permittedCountries !== undefined) data.permittedCountries = input.permittedCountries;
      if (input.providerPermittedCountries !== undefined) {
        data.providerPermittedCountries = input.providerPermittedCountries;
      }

      const cid = mapCallerIdRow(
        await tx.callerIdNumber.update({
          where: { id: existing.id },
          data,
        })
      );
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'caller_id.updated',
        resourceType: 'caller_id',
        resourceId: cid.id,
        metadata: { status: cid.status, permittedCountries: cid.permittedCountries },
      });
      return cid;
    });
  }
}
