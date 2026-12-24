import { getEmailMode } from '../../config/env.ts';
import { getWorkspaceCompanyProfile, RinglyStore, toSafeUser } from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { CAPABILITY_REGISTRY, getProviderAdapter } from '../../providers/adapters.ts';
import { VERIFIED_RATE_TABLE } from '../../utils/phone.ts';
import { UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';

export class BootstrapService {
  constructor(private readonly store: RinglyStore) {}

  async getBootstrap(workspaceId: string, user: User) {
    const db = await this.store.getSnapshot();
    const ws = db.workspaces.find((w) => w.id === workspaceId)!;
    const isAdmin = user.role === 'ADMIN';

    const activeReservations = db.reservations.filter(
      (r) => r.workspaceId === workspaceId && UNRELEASED_RESERVATION_STATES.has(r.state)
    );

    // Global phone number availability for all workspace users (no individual assignments).
    const callerIds = db.callerIds
      .filter((c) => c.workspaceId === workspaceId)
      .map((c) => {
        const activeRes = activeReservations.find((r) => r.callerIdId === c.id);
        const ownerUser = activeRes ? db.users.find((u) => u.id === activeRes.userId) : undefined;
        return {
          ...c,
          availability: activeRes
            ? 'BUSY'
            : c.status === 'active' && c.approvedForOutbound
            ? 'AVAILABLE'
            : 'UNAVAILABLE',
          activeReservation: activeRes
            ? {
                id: activeRes.id,
                state: activeRes.state,
                reservedByName: ownerUser?.name ?? 'Team member',
                reservedBySelf: activeRes.userId === user.id,
                expiresAt: activeRes.expiresAt,
              }
            : null,
        };
      });

    const contacts = db.contacts.filter((c) => c.workspaceId === workspaceId && !c.archived);
    const categories = db.categories.filter((c) => c.workspaceId === workspaceId && !c.archived);
    // Strict per-user script independence
    const scripts = db.scripts.filter((s) => s.workspaceId === workspaceId && !s.archived && s.ownerUserId === user.id);
    const suppression = db.suppressionEntries.filter((s) => s.workspaceId === workspaceId && s.active);
    const calls = db.calls
      .filter((c) => c.workspaceId === workspaceId && !c.deletedAt && (isAdmin || c.userId === user.id))
      .slice(0, 200);
    const followUps = db.followUps.filter((f) => f.workspaceId === workspaceId && (isAdmin || f.userId === user.id));
    const voicemails = db.voicemails.filter((v) => v.workspaceId === workspaceId && (isAdmin || v.routedUserId === user.id));
    const notifications = db.notifications
      .filter((n) => n.workspaceId === workspaceId && n.userId === user.id)
      .slice(0, 50);
    const targets = db.targets.filter(
      (t) => t.workspaceId === workspaceId && (isAdmin || t.scope === 'team' || t.userId === user.id)
    );
    const users = db.users
      .filter((u) => u.workspaceId === workspaceId && !u.deletedAt)
      .map((u) => (isAdmin ? toSafeUser(u) : { id: u.id, name: u.name, role: u.role, status: u.status, jobTitle: u.jobTitle }));

    const providers = isAdmin
      ? db.providerConnections
          .filter((p) => p.workspaceId === workspaceId)
          .map(({ encryptedCredentials, ...safe }) => {
            const adapter = getProviderAdapter(safe.providerId);
            return {
              ...safe,
              mode: 'live' as const,
              answerUrlPath: safe.answerUrlPath || `${safe.webhookUrlPath}/answer`,
              hasCredentials: Boolean(encryptedCredentials),
              requiredCredentialFields: adapter.requiredCredentialFields,
            };
          })
      : [];

    const recordingPolicies = db.recordingPolicies.filter((p) => p.workspaceId === workspaceId);
    const reservations = isAdmin ? activeReservations : activeReservations.filter((r) => r.userId === user.id);
    const auditLogs = isAdmin ? db.auditLogs.filter((a) => a.workspaceId === workspaceId).slice(0, 120) : [];
    const invitations = isAdmin ? db.invitations.filter((i) => i.workspaceId === workspaceId).slice(0, 50) : [];
    // Strictly owner-only reminders — NO Admin bypass
    const reminders = (db.reminders || []).filter((r) => r.workspaceId === workspaceId && r.ownerUserId === user.id);
    const company = getWorkspaceCompanyProfile(ws);

    return {
      user: toSafeUser(user),
      workspace: ws,
      company,
      users,
      callerIds,
      contacts,
      categories,
      scripts,
      suppression,
      calls,
      followUps,
      reminders,
      voicemails,
      notifications,
      targets,
      providers,
      capabilities: CAPABILITY_REGISTRY,
      rates: VERIFIED_RATE_TABLE,
      recordingPolicies,
      reservations,
      auditLogs,
      invitations,
      email: getEmailMode(),
    };
  }
}
