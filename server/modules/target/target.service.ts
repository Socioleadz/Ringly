import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { mapTargetRow } from '../../database/mappers.ts';
import type { User } from '../../database/types.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';

export class TargetService {
  constructor(private readonly store: RinglyStore) {}

  async updateTarget(
    workspaceId: string,
    actor: User,
    input: { scope: 'team' | 'user'; userId?: string | null; callTarget: number; meetingTarget: number }
  ) {
    return this.store.withDbTransaction(async (tx) => {
      const targetUserId = input.scope === 'user' ? input.userId ?? null : null;
      const now = new Date();
      const existing = await tx.target.findFirst({
        where: {
          workspaceId,
          scope: input.scope,
          userId: targetUserId,
          period: 'daily',
        },
      });

      const rec = mapTargetRow(
        existing
          ? await tx.target.update({
              where: { id: existing.id },
              data: {
                callTarget: input.callTarget,
                meetingTarget: input.meetingTarget,
                updatedAt: now,
              },
            })
          : await tx.target.create({
              data: {
                id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
                workspaceId,
                scope: input.scope,
                userId: targetUserId,
                period: 'daily',
                callTarget: input.callTarget,
                meetingTarget: input.meetingTarget,
                updatedAt: now,
              },
            })
      );

      if (input.scope === 'user' && targetUserId) {
        await tx.user.updateMany({
          where: { id: targetUserId, workspaceId, deletedAt: null },
          data: {
            dailyTarget: input.callTarget,
            dailyMeetingTarget: input.meetingTarget,
            updatedAt: now,
          },
        });
      }

      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'target.updated',
        resourceType: 'target',
        resourceId: rec.id,
        metadata: {
          scope: rec.scope,
          userId: targetUserId,
          callTarget: rec.callTarget,
          meetingTarget: rec.meetingTarget,
        },
      });
      broadcastDomainEvent({
        event: 'TargetUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { target: rec },
      });
      return rec;
    });
  }

  async bulkAssign(
    workspaceId: string,
    actor: User,
    input: { callTarget: number; meetingTarget: number; userIds?: string[] }
  ) {
    const updatedUsers = await this.store.withDbTransaction(async (tx) => {
      const now = new Date();
      const activeUsers = await tx.user.findMany({
        where: { workspaceId, status: 'ACTIVE', deletedAt: null },
        select: { id: true, dailyTarget: true, dailyMeetingTarget: true },
      });
      const targetSet = input.userIds && input.userIds.length > 0 ? new Set(input.userIds) : null;
      const toUpdateIds = activeUsers
        .filter((u) => !targetSet || targetSet.has(u.id))
        .map((u) => u.id);

      if (toUpdateIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: toUpdateIds }, workspaceId },
          data: {
            dailyTarget: input.callTarget,
            dailyMeetingTarget: input.meetingTarget,
            updatedAt: now,
          },
        });
      }

      const existingTargets = await tx.target.findMany({
        where: {
          workspaceId,
          scope: 'user',
          userId: { in: toUpdateIds },
          period: 'daily',
        },
      });
      const existingByUser = new Map(existingTargets.map((t) => [t.userId, t]));

      for (const uid of toUpdateIds) {
        const existing = existingByUser.get(uid);
        if (existing) {
          await tx.target.update({
            where: { id: existing.id },
            data: {
              callTarget: input.callTarget,
              meetingTarget: input.meetingTarget,
              updatedAt: now,
            },
          });
        } else {
          await tx.target.create({
            data: {
              id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
              workspaceId,
              scope: 'user',
              userId: uid,
              period: 'daily',
              callTarget: input.callTarget,
              meetingTarget: input.meetingTarget,
              updatedAt: now,
            },
          });
        }
      }

      const teamCallsTotal = activeUsers.reduce(
        (sum, u) => sum + (!targetSet || targetSet.has(u.id) ? input.callTarget : u.dailyTarget),
        0
      );
      const teamMeetingsTotal = activeUsers.reduce(
        (sum, u) =>
          sum + (!targetSet || targetSet.has(u.id) ? input.meetingTarget : u.dailyMeetingTarget ?? 3),
        0
      );

      const teamRec = await tx.target.findFirst({
        where: { workspaceId, scope: 'team', period: 'daily' },
      });
      if (teamRec) {
        await tx.target.update({
          where: { id: teamRec.id },
          data: {
            callTarget: teamCallsTotal,
            meetingTarget: teamMeetingsTotal,
            updatedAt: now,
          },
        });
      } else {
        await tx.target.create({
          data: {
            id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
            workspaceId,
            scope: 'team',
            userId: null,
            period: 'daily',
            callTarget: teamCallsTotal,
            meetingTarget: teamMeetingsTotal,
            updatedAt: now,
          },
        });
      }

      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'target.bulk_assigned',
        resourceType: 'target',
        resourceId: workspaceId,
        metadata: {
          callTarget: input.callTarget,
          meetingTarget: input.meetingTarget,
          usersUpdated: toUpdateIds.length,
        },
      });
      broadcastDomainEvent({
        event: 'TargetUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { bulk: true, callTarget: input.callTarget, count: toUpdateIds.length },
      });
      return toUpdateIds.length;
    });

    return { ok: true, updatedUsers, callTarget: input.callTarget, meetingTarget: input.meetingTarget };
  }
}
