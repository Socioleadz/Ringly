import React from 'react';
import { AuthScreen } from '../components/AuthScreen';
import type { AuthRoute, SafeUser, Workspace } from '../lib/types';

interface AuthPageProps {
  route: AuthRoute;
  onNavigateAuth: (target: AuthRoute, replace?: boolean) => void;
  onAuthenticated: (token: string, user: SafeUser, ws: Workspace) => void;
}

export const AuthPage: React.FC<AuthPageProps> = (props) => <AuthScreen {...props} />;
