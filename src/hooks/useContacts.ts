import { useCallback, useState } from 'react';
import { contactService } from '../services/contact.service';

export function useContacts() {
  const [loading, setLoading] = useState(false);

  const createContact = useCallback(async (payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await contactService.create(payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const updateContact = useCallback(async (id: string, payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      return await contactService.update(id, payload);
    } finally {
      setLoading(false);
    }
  }, []);

  const importCsv = useCallback(async (rows: Array<Record<string, string>>) => {
    setLoading(true);
    try {
      return await contactService.importCsv(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  const exportCsv = useCallback(async (scope: 'all' | 'assigned') => {
    return contactService.exportCsv(scope);
  }, []);

  return { loading, createContact, updateContact, importCsv, exportCsv };
}
