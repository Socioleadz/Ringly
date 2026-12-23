import { httpClient } from '../api/httpClient';
import type { SafeUser, Workspace } from '../lib/types';

export interface AuthResponse {
  accessToken: string;
  user: SafeUser;
  workspace: Workspace;
  mfaRequired?: boolean;
}

export const authService = {
  register: (payload: {
    workspaceName: string;
    workspaceType?: 'INDIVIDUAL' | 'COMPANY';
    name: string;
    email: string;
    password: string;
    timezone?: string;
  }) => httpClient.post<AuthResponse>('/auth/register', payload),

  login: (payload: { email: string; password: string; totpCode?: string }) =>
    httpClient.post<AuthResponse>('/auth/login', payload),

  forgotPassword: (email: string) =>
    httpClient.post<{ message: string }>('/auth/forgot-password', { email }),

  acceptInvitation: (payload: { token: string; name: string; password: string }) =>
    httpClient.post<AuthResponse>('/auth/invitations/accept', payload),

  resetPassword: (payload: { token: string; newPassword: string }) =>
    httpClient.post<{ ok: boolean; message: string }>('/auth/reset-password', payload),
};
