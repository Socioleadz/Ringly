import { httpClient } from '../api/httpClient';
import type { SafeUser, ThemePreference } from '../lib/types';

export const userService = {
  updateMe: (payload: {
    name?: string;
    jobTitle?: string;
    timezone?: string;
    themePreference?: ThemePreference;
    defaultCallerIdId?: string | null;
    dailyTarget?: number;
    notificationsEnabled?: boolean;
  }) => httpClient.patch<{ user: SafeUser }>('/me', payload),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    httpClient.post<{ ok: boolean; accessToken: string; message: string }>('/me/password', payload),

  setupMfa: () =>
    httpClient.post<{ secret: string; otpauthUri: string; recoveryCodes: string[] }>('/me/mfa/setup'),

  verifyMfa: (code: string) =>
    httpClient.post<{ mfaEnabled: boolean }>('/me/mfa/verify', { code }),

  inviteUser: (payload: { email: string; name: string; role: 'ADMIN' | 'USER' }) =>
    httpClient.post<{ invitation: unknown; manualInviteLink: string | null; expiresInMinutes: number }>(
      '/admin/invitations',
      payload
    ),

  generateResetLink: (userId: string) =>
    httpClient.post<{ manualResetLink: string; expiresInMinutes: number; sessionsRevoked: boolean }>(
      `/admin/users/${userId}/reset-link`
    ),

  adminUpdateUser: (
    userId: string,
    payload: {
      jobTitle?: string;
      role?: 'ADMIN' | 'USER';
      status?: 'ACTIVE' | 'DEACTIVATED';
      defaultCallerIdId?: string | null;
      dailyTarget?: number;
      dailyMeetingTarget?: number;
      assignedCallerIdIds?: string[];
    }
  ) => httpClient.patch<{ user: SafeUser }>(`/admin/users/${userId}`, payload),

  deleteUser: (userId: string, reassignToUserId?: string | null) => {
    const query = reassignToUserId ? `?reassignToUserId=${encodeURIComponent(reassignToUserId)}` : '';
    return httpClient.delete<{ ok: boolean; stepsCompleted: string[] }>(`/admin/users/${userId}${query}`);
  },

  deactivateUser: (userId: string, reassignToUserId: string | null = null) =>
    httpClient.post<{ user: SafeUser; stepsCompleted: string[]; keptReservationsUntilVerified: number }>(
      `/admin/users/${userId}/deactivate`,
      { reassignToUserId }
    ),
};
