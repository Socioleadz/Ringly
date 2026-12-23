import { useCallback, useState } from 'react';
import { companyService, PublicCompanyResponse } from '../services/company.service';

export function useCompany() {
  const [loading, setLoading] = useState(false);

  const fetchPublicCompany = useCallback(async (): Promise<PublicCompanyResponse> => {
    return companyService.getPublic();
  }, []);

  const updateCompany = useCallback(async (payload: Parameters<typeof companyService.update>[0]) => {
    setLoading(true);
    try {
      return await companyService.update(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, fetchPublicCompany, updateCompany };
}
