import { getWorkspaceCompanyProfile, RinglyStore } from '../../database/index.ts';
import type { RecordingPolicy, User, WorkspaceSettings } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';

export class ComplianceService {
  constructor(private readonly store: RinglyStore) {}

  async updateSettings(
    workspaceId: string,
    actor: User,
    input: {
      workspaceName?: string;
      outboundSuspended?: boolean;
      outboundSuspendedReason?: string | null;
      settings?: Partial<WorkspaceSettings>;
    }
  ) {
    return this.store.withTransaction((db) => {
      const ws = db.workspaces.find((w) => w.id === workspaceId)!;
      if (input.workspaceName !== undefined) {
        ws.name = input.workspaceName.trim();
        const profile = getWorkspaceCompanyProfile(ws);
        ws.companyProfile = {
          ...profile,
          name: ws.name,
          updatedAt: new Date().toISOString(),
          updatedByUserId: actor.id,
        };
      }
      if (input.outboundSuspended !== undefined) ws.outboundSuspended = input.outboundSuspended;
      if (input.outboundSuspendedReason !== undefined) ws.outboundSuspendedReason = input.outboundSuspendedReason;
      if (input.settings) {
        ws.settings = { ...ws.settings, ...input.settings };
      }
      ws.updatedAt = new Date().toISOString();
      appendAudit(db, {
        workspaceId: ws.id,
        actor,
        action: 'workspace.settings_updated',
        resourceType: 'workspace',
        resourceId: ws.id,
        metadata: { outboundSuspended: ws.outboundSuspended },
      });
      return ws;
    });
  }

  async updateRecordingPolicy(
    workspaceId: string,
    actor: User,
    id: string,
    input: {
      enabled?: boolean;
      consentMethod?: RecordingPolicy['consentMethod'];
      announcementText?: string;
      legalApprovalNote?: string;
    }
  ) {
    return this.store.withTransaction((db) => {
      const pol = db.recordingPolicies.find((p) => p.id === id && p.workspaceId === workspaceId);
      if (!pol) throw createAppError(404, 'POLICY_NOT_FOUND', 'Recording policy not found.');
      if (input.enabled !== undefined) pol.enabled = input.enabled;
      if (input.consentMethod !== undefined) pol.consentMethod = input.consentMethod;
      if (input.announcementText !== undefined) pol.announcementText = input.announcementText;
      if (input.legalApprovalNote !== undefined) pol.legalApprovalNote = input.legalApprovalNote;
      pol.version += 1;
      pol.updatedAt = new Date().toISOString();
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'recording_policy.updated',
        resourceType: 'recording_policy',
        resourceId: pol.id,
        metadata: {
          jurisdiction: pol.jurisdiction,
          version: pol.version,
          consentMethod: pol.consentMethod,
          enabled: pol.enabled,
        },
      });
      return pol;
    });
  }
}
