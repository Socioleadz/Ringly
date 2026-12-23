import { getWorkspaceCompanyProfile, RinglyStore } from '../../database/index.ts';
import type { User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { appendAudit } from '../../utils/audit.ts';
import { isSafeHttpUrl } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';

function isSafeLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 350_000) return false;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

export class CompanyService {
  constructor(private readonly store: RinglyStore) {}

  async getPublicCompany() {
    const snap = await this.store.getSnapshot();
    const primary = snap.workspaces[0];
    if (!primary) return { company: null, initialized: false };
    const profile = getWorkspaceCompanyProfile(primary);
    return {
      initialized: true,
      company: {
        name: profile.name,
        logoUrl: profile.logoUrl || '',
        website: profile.website || '',
        email: profile.email || '',
        phone: profile.phone || '',
        address: profile.address || '',
      },
    };
  }

  async updateCompany(
    workspaceId: string,
    actor: User,
    input: { name: string; address: string; email: string; phone: string; website: string; logoUrl: string }
  ) {
    if (input.website.trim() && !isSafeHttpUrl(input.website.trim())) {
      throw createAppError(400, 'INVALID_URL', 'Website must start with http:// or https://');
    }
    if (input.logoUrl.trim() && !isSafeLogoUrl(input.logoUrl.trim())) {
      throw createAppError(
        400,
        'INVALID_LOGO',
        'Logo must be a valid https:// URL or PNG/JPEG/WebP image under 250KB.'
      );
    }
    return this.store.withTransaction((db) => {
      const ws = db.workspaces.find((w) => w.id === workspaceId)!;
      const now = new Date().toISOString();
      ws.name = input.name.trim();
      ws.companyProfile = {
        name: input.name.trim(),
        address: input.address.trim(),
        email: input.email.trim(),
        phone: input.phone.trim(),
        website: input.website.trim(),
        logoUrl: input.logoUrl.trim(),
        updatedAt: now,
        updatedByUserId: actor.id,
      };
      ws.updatedAt = now;
      appendAudit(db, {
        workspaceId: ws.id,
        actor,
        action: 'company.profile_updated',
        resourceType: 'company',
        resourceId: ws.id,
        metadata: { name: ws.companyProfile.name },
      });
      broadcastDomainEvent({
        event: 'CompanyUpdated',
        workspaceId: ws.id,
        publicToWorkspace: true,
        payload: { company: ws.companyProfile },
      });
      return ws.companyProfile;
    });
  }
}
