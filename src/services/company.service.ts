import { httpClient } from '../api/httpClient';
import type { CompanyProfile } from '../lib/types';

export interface PublicCompanyResponse {
  initialized: boolean;
  company: Pick<CompanyProfile, 'name' | 'logoUrl' | 'website' | 'email' | 'phone' | 'address'> | null;
}

export const companyService = {
  getPublic: () => httpClient.get<PublicCompanyResponse>('/company'),
  update: (payload: {
    name: string;
    address?: string;
    email?: string;
    phone?: string;
    website?: string;
    logoUrl?: string;
  }) => httpClient.patch<{ company: CompanyProfile }>('/admin/company', payload),
};
