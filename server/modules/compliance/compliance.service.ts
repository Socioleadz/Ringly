import { getWorkspaceCompanyProfile, type RinglyStore } from '../../database/index.ts';
import { asJson, mapRecordingPolicyRow, mapWorkspaceRow } from '../../database/mappers.ts';
import type { RecordingPolicy, User, WorkspaceSettings } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';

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
    return this.store.withDbTransaction(async (tx) => {
      const wsRow = await tx.workspace.findUnique({ where: { id: workspaceId } });
      if (!wsRow) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      const ws = mapWorkspaceRow(wsRow);
      const now = new Date();

      let nextName = ws.name;
      let nextProfile = ws.companyProfile;
      if (input.workspaceName !== undefined) {
        nextName = input.workspaceName.trim();
        const profile = getWorkspaceCompanyProfile(ws);
        nextProfile = {
          ...profile,
          name: nextName,
          updatedAt: now.toISOString(),
          updatedByUserId: actor.id,
        };
      }

      const nextSettings = input.settings ? { ...ws.settings, ...input.settings } : ws.settings;
      const updated = mapWorkspaceRow(
        await tx.workspace.update({
          where: { id: workspaceId },
          data: {
            name: nextName,
            outboundSuspended: input.outboundSuspended ?? ws.outboundSuspended,
            outboundSuspendedReason:
              input.outboundSuspendedReason !== undefined
                ? input.outboundSuspendedReason
                : ws.outboundSuspendedReason,
            settingsJson: asJson(nextSettings),
            companyProfileJson: asJson(nextProfile ?? getWorkspaceCompanyProfile(ws)),
            updatedAt: now,
          },
        })
      );

      await createAuditLog(tx, {
        workspaceId: updated.id,
        actor,
        action: 'workspace.settings_updated',
        resourceType: 'workspace',
        resourceId: updated.id,
        metadata: { outboundSuspended: updated.outboundSuspended },
      });
      return updated;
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
    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.recordingPolicy.findFirst({
        where: { id, workspaceId },
      });
      if (!existing) throw createAppError(404, 'POLICY_NOT_FOUND', 'Recording policy not found.');

      const updated = mapRecordingPolicyRow(
        await tx.recordingPolicy.update({
          where: { id: existing.id },
          data: {
            enabled: input.enabled ?? existing.enabled,
            consentMethod: input.consentMethod ?? existing.consentMethod,
            announcementText: input.announcementText ?? existing.announcementText,
            legalApprovalNote: input.legalApprovalNote ?? existing.legalApprovalNote,
            version: existing.version + 1,
            updatedAt: new Date(),
          },
        })
      );

      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'recording_policy.updated',
        resourceType: 'recording_policy',
        resourceId: updated.id,
        metadata: {
          jurisdiction: updated.jurisdiction,
          version: updated.version,
          consentMethod: updated.consentMethod,
          enabled: updated.enabled,
        },
      });
      return updated;
    });
  }
}
