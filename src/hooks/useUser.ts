import { useCallback, useState } from 'react';
import { sessionService } from '../services/session.service';
import { userService } from '../services/user.service';

export function useUser() {
  const [loading, setLoading] = useState(false);

  const wrap = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setLoading(true);
    try {
      return await fn();
    } finally {
      setLoading(false);
    }
  }, []);

  const updateProfile = useCallback(
    (payload: Parameters<typeof userService.updateMe>[0]) => wrap(() => userService.updateMe(payload)),
    [wrap]
  );

  const changePassword = useCallback(
    (payload: Parameters<typeof userService.changePassword>[0]) =>
      wrap(async () => {
        const res = await userService.changePassword(payload);
        if (res.accessToken) sessionService.setToken(res.accessToken);
        return res;
      }),
    [wrap]
  );

  const setupMfa = useCallback(() => wrap(() => userService.setupMfa()), [wrap]);
  const verifyMfa = useCallback((code: string) => wrap(() => userService.verifyMfa(code)), [wrap]);

  const inviteUser = useCallback(
    (payload: Parameters<typeof userService.inviteUser>[0]) => wrap(() => userService.inviteUser(payload)),
    [wrap]
  );

  const generateResetLink = useCallback(
    (userId: string) => wrap(() => userService.generateResetLink(userId)),
    [wrap]
  );

  const adminUpdateUser = useCallback(
    (userId: string, payload: Parameters<typeof userService.adminUpdateUser>[1]) =>
      wrap(() => userService.adminUpdateUser(userId, payload)),
    [wrap]
  );

  const deleteUser = useCallback(
    (userId: string, reassignToUserId?: string | null) =>
      wrap(() => userService.deleteUser(userId, reassignToUserId)),
    [wrap]
  );

  const deactivateUser = useCallback(
    (userId: string, reassignToUserId: string | null = null) =>
      wrap(() => userService.deactivateUser(userId, reassignToUserId)),
    [wrap]
  );

  return {
    loading,
    updateProfile,
    changePassword,
    setupMfa,
    verifyMfa,
    inviteUser,
    generateResetLink,
    adminUpdateUser,
    deleteUser,
    deactivateUser,
  };
}
