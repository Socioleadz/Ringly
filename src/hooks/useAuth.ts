import { useCallback, useState } from 'react';
import { authService } from '../services/auth.service';

export function useAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setLoading(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication request failed.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(
    (payload: Parameters<typeof authService.register>[0]) => run(() => authService.register(payload)),
    [run]
  );

  const login = useCallback(
    (payload: Parameters<typeof authService.login>[0]) => run(() => authService.login(payload)),
    [run]
  );

  const forgotPassword = useCallback(
    (email: string) => run(() => authService.forgotPassword(email)),
    [run]
  );

  const acceptInvitation = useCallback(
    (payload: Parameters<typeof authService.acceptInvitation>[0]) =>
      run(() => authService.acceptInvitation(payload)),
    [run]
  );

  const resetPassword = useCallback(
    (payload: Parameters<typeof authService.resetPassword>[0]) => run(() => authService.resetPassword(payload)),
    [run]
  );

  return { loading, error, setError, register, login, forgotPassword, acceptInvitation, resetPassword };
}
