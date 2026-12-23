import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { appendAudit } from '../../utils/audit.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';

export class TargetService {
  constructor(private readonly store: RinglyStore) {}

  async updateTarget(
    workspaceId: string,
    actor: User,
    input: { scope: 'team' | 'user'; userId?: string | null; callTarget: number; meetingTarget: number }
  ) {
    return this.store.withTransaction((db) => {
      const targetUserId = input.scope === 'user' ? input.userId ?? null : null;
      let rec = db.targets.find(
        (t) => t.workspaceId === workspaceId && t.scope === input.scope && t.userId === targetUserId && t.period === 'daily'
      );
      const now = new Date().toISOString();
      if (rec) {
        rec.callTarget = input.callTarget;
        rec.meetingTarget = input.meetingTarget;
        rec.updatedAt = now;
      } else {
        rec = {
          id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
          workspaceId,
          scope: input.scope,
          userId: targetUserId,
          period: 'daily',
          callTarget: input.callTarget,
          meetingTarget: input.meetingTarget,
          updatedAt: now,
        };
        db.targets.push(rec);
      }
      if (input.scope === 'user' && targetUserId) {
        const usr = db.users.find((u) => u.id === targetUserId && u.workspaceId === workspaceId && !u.deletedAt);
        if (usr) {
          usr.dailyTarget = input.callTarget;
          usr.dailyMeetingTarget = input.meetingTarget;
          usr.updatedAt = now;
        }
      }
      appendAudit(db, {
        workspaceId,
        actor,
        action: 'target.updated',
        resourceType: 'target',
        resourceId: rec.id,
        metadata: { scope: rec.scope, userId: targetUserId, callTarget: rec.callTarget, meetingTarget: rec.meetingTarget },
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
    const updatedUsers = await this.store.withTransaction((db) => {
      const now = new Date().toISOString();
      const activeUsers = db.users.filter((u) => u.workspaceId === workspaceId && u.status === 'ACTIVE' && !u.deletedAt);
      const targetSet = input.userIds && input.userIds.length > 0 ? new Set(input.userIds) : null;
      let count = 0;

      for (const u of activeUsers) {
        if (targetSet && !targetSet.has(u.id)) continue;
        u.dailyTarget = input.callTarget;
        u.dailyMeetingTarget = input.meetingTarget;
        u.updatedAt = now;
        const existing = db.targets.find(
          (t) => t.workspaceId === workspaceId && t.scope === 'user' && t.userId === u.id && t.period === 'daily'
        );
        if (existing) {
          existing.callTarget = input.callTarget;
          existing.meetingTarget = input.meetingTarget;
          existing.updatedAt = now;
        } else {
          db.targets.push({
            id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
            workspaceId,
            scope: 'user',
            userId: u.id,
            period: 'daily',
            callTarget: input.callTarget,
            meetingTarget: input.meetingTarget,
            updatedAt: now,
          });
        }
        count++;
      }

      const teamCallsTotal = activeUsers.reduce((sum, u) => sum + u.dailyTarget, 0);
      const teamMeetingsTotal = activeUsers.reduce((sum, u) => sum + (u.dailyMeetingTarget ?? 3), 0);
      const teamRec = db.targets.find((t) => t.workspaceId === workspaceId && t.scope === 'team' && t.period === 'daily');
      if (teamRec) {
        teamRec.callTarget = teamCallsTotal;
        teamRec.meetingTarget = teamMeetingsTotal;
        teamRec.updatedAt = now;
      } else {
        db.targets.push({
          id: `tgt_${crypto.randomUUID().slice(0, 6)}`,
          workspaceId,
          scope: 'team',
          userId: null,
          period: 'daily',
          callTarget: teamCallsTotal,
          meetingTarget: teamMeetingsTotal,
          updatedAt: now,
        });
      }

      appendAudit(db, {
        workspaceId,
        actor,
        action: 'target.bulk_assigned',
        resourceType: 'target',
        resourceId: workspaceId,
        metadata: { callTarget: input.callTarget, meetingTarget: input.meetingTarget, usersUpdated: count },
      });
      broadcastDomainEvent({
        event: 'TargetUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { bulk: true, callTarget: input.callTarget, count },
      });
      return count;
    });

    return { ok: true, updatedUsers, callTarget: input.callTarget, meetingTarget: input.meetingTarget };
  }
}
