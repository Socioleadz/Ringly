import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { CallerIdNumber, User } from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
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
    const saved = await this.store.withTransaction((db) => {
      const conn = db.providerConnections.find((p) => p.id === id && p.workspaceId === workspaceId);
      if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

      conn.mode = 'live';
      if (input.enabled !== undefined) conn.enabled = input.enabled;
      if (input.providerSpendCapUsd !== undefined) conn.providerSpendCapUsd = input.providerSpendCapUsd;
      if (input.geoPermissionsConfigured !== undefined) conn.geoPermissionsConfigured = input.geoPermissionsConfigured;

      let mergedCreds: Record<string, string> | null = null;
      if (input.credentials && Object.keys(input.credentials).length > 0) {
        const existing = safeDecryptCreds(conn.encryptedCredentials);
        mergedCreds = { ...existing };
        for (const [k, v] of Object.entries(input.credentials)) {
          if (v && v.trim().length > 0) {
            mergedCreds[k] = v.trim();
          }
        }
        conn.encryptedCredentials = encryptSecret(JSON.stringify(mergedCreds));
        conn.credentialFieldsConfigured = Object.keys(mergedCreds).filter((k) => Boolean(mergedCreds![k]));
        // Do NOT blindly mark connected until live verification passes.
        conn.status = 'unconfigured';
        conn.lastError = null;
      }

      conn.updatedAt = new Date().toISOString();
      appendAudit(db, {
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
    const snap = await this.store.getSnapshot();
    const conn = snap.providerConnections.find((p) => p.id === id && p.workspaceId === workspaceId);
    if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');

    const creds = safeDecryptCreds(conn.encryptedCredentials);
    const adapter = getProviderAdapter(conn.providerId);
    const result = await adapter.verifyCredentials(creds);

    const updated = await this.store.withTransaction((db) => {
      const target = db.providerConnections.find((p) => p.id === id && p.workspaceId === workspaceId)!;
      const nowIso = new Date().toISOString();
      target.mode = 'live';
      if (result.verified) {
        target.status = 'connected';
        target.lastVerifiedAt = nowIso;
        target.lastError = null;
        if (result.capabilitiesDetected) {
          target.voiceCapabilitiesJson = result.capabilitiesDetected;
        }
      } else {
        target.status = 'error';
        target.lastError = result.error || 'Provider credential verification failed.';
      }
      target.updatedAt = nowIso;
      appendAudit(db, {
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
    return this.store.withTransaction((db) => {
      const conn = db.providerConnections.find((p) => p.id === id && p.workspaceId === workspaceId);
      if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');
      conn.encryptedCredentials = null;
      conn.credentialFieldsConfigured = [];
      conn.status = 'unconfigured';
      conn.lastVerifiedAt = null;
      conn.lastError = null;
      conn.voiceCapabilitiesJson = null;
      conn.updatedAt = new Date().toISOString();
      appendAudit(db, {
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

    return this.store.withTransaction((db) => {
      const conn = db.providerConnections.find(
        (p) => p.id === input.providerConnectionId && p.workspaceId === workspaceId
      );
      if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');
      const now = new Date().toISOString();
      const rec: CallerIdNumber = {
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
        voiceCapabilitiesJson: null,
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
        providerPermittedCountries: conn.geoPermissionsConfigured,
        rateVerified: true,
        createdAt: now,
        updatedAt: now,
      };
      db.callerIds.push(rec);
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'caller_id.registered',
        resourceType: 'caller_id',
        resourceId: rec.id,
        metadata: { phoneE164: rec.phoneE164, providerId: rec.providerId, permittedCountries: rec.permittedCountries },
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
    return this.store.withTransaction((db) => {
      const cid = db.callerIds.find((c) => c.id === id && c.workspaceId === workspaceId);
      if (!cid) throw createAppError(404, 'CALLER_ID_NOT_FOUND', 'Caller ID not found.');
      if (input.approvedForOutbound !== undefined) {
        cid.approvedForOutbound = input.approvedForOutbound;
        cid.approvedByUserId = input.approvedForOutbound ? actor.id : null;
        cid.approvedAt = input.approvedForOutbound ? new Date().toISOString() : null;
        cid.status = input.approvedForOutbound ? 'active' : 'pending_approval';
      }
      if (input.status !== undefined) cid.status = input.status;
      if (input.providerNumberSid !== undefined) cid.providerNumberSid = input.providerNumberSid;
      // Keep numbers globally available across the workspace.
      cid.isSharedPool = true;
      cid.assignedUserIds = [];
      if (input.permittedCountries !== undefined) cid.permittedCountries = input.permittedCountries;
      if (input.providerPermittedCountries !== undefined) cid.providerPermittedCountries = input.providerPermittedCountries;
      cid.updatedAt = new Date().toISOString();
      appendAudit(db, {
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
