import { getWorkspaceCompanyProfile, type RinglyStore } from '../../database/index.ts';
import { asJson, mapWorkspaceRow } from '../../database/mappers.ts';
import type { CompanyProfile, User } from '../../database/types.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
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
    const primaryRow = await this.store.prisma.workspace.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    if (!primaryRow) return { company: null, initialized: false };
    const profile = getWorkspaceCompanyProfile(mapWorkspaceRow(primaryRow));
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

    return this.store.withDbTransaction(async (tx) => {
      const existing = await tx.workspace.findUnique({ where: { id: workspaceId } });
      if (!existing) throw createAppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

      const now = new Date();
      const companyProfile: CompanyProfile = {
        name: input.name.trim(),
        address: input.address.trim(),
        email: input.email.trim(),
        phone: input.phone.trim(),
        website: input.website.trim(),
        logoUrl: input.logoUrl.trim(),
        updatedAt: now.toISOString(),
        updatedByUserId: actor.id,
      };

      await tx.workspace.update({
        where: { id: workspaceId },
        data: {
          name: companyProfile.name,
          companyProfileJson: asJson(companyProfile),
          updatedAt: now,
        },
      });
      await createAuditLog(tx, {
        workspaceId,
        actor,
        action: 'company.profile_updated',
        resourceType: 'company',
        resourceId: workspaceId,
        metadata: { name: companyProfile.name },
      });
      broadcastDomainEvent({
        event: 'CompanyUpdated',
        workspaceId,
        publicToWorkspace: true,
        payload: { company: companyProfile },
      });
      return companyProfile;
    });
  }
}
