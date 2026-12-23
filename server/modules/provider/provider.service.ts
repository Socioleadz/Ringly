import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { CallerIdNumber, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { encryptSecret } from '../../utils/crypto.ts';
import { normalizePhoneE164 } from '../../utils/phone.ts';

export class ProviderService {
  constructor(private readonly store: RinglyStore) {}

  async updateProvider(
    workspaceId: string,
    actor: User,
    id: string,
    input: {
      enabled?: boolean;
      mode?: 'sandbox' | 'live';
      credentials?: Record<string, string>;
      providerSpendCapUsd?: number | null;
      geoPermissionsConfigured?: string[];
    }
  ) {
    return this.store.withTransaction((db) => {
      const conn = db.providerConnections.find((p) => p.id === id && p.workspaceId === workspaceId);
      if (!conn) throw createAppError(404, 'PROVIDER_NOT_FOUND', 'Provider connection not found.');
      if (input.enabled !== undefined) conn.enabled = input.enabled;
      if (input.mode !== undefined) conn.mode = input.mode;
      if (input.providerSpendCapUsd !== undefined) conn.providerSpendCapUsd = input.providerSpendCapUsd;
      if (input.geoPermissionsConfigured !== undefined) conn.geoPermissionsConfigured = input.geoPermissionsConfigured;
      if (input.credentials && Object.keys(input.credentials).length > 0) {
        conn.encryptedCredentials = encryptSecret(JSON.stringify(input.credentials));
        conn.credentialFieldsConfigured = Object.keys(input.credentials).filter((k) => Boolean(input.credentials![k]));
        conn.status = 'connected';
        conn.lastVerifiedAt = new Date().toISOString();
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
          mode: conn.mode,
          credentialsUpdated: Boolean(input.credentials),
        },
      });
      const { encryptedCredentials, ...safe } = conn;
      return { ...safe, hasCredentials: Boolean(encryptedCredentials) };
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
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: input.approvedForOutbound,
        approvedByUserId: input.approvedForOutbound ? actor.id : null,
        approvedAt: input.approvedForOutbound ? now : null,
        status: input.approvedForOutbound ? 'active' : 'pending_approval',
        assignedUserIds: input.assignedUserIds,
        isSharedPool: input.isSharedPool,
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
      if (input.isSharedPool !== undefined) cid.isSharedPool = input.isSharedPool;
      if (input.assignedUserIds !== undefined) cid.assignedUserIds = input.assignedUserIds;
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
