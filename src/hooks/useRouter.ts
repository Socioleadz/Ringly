import { useCallback, useEffect, useState } from 'react';
import type { AppRoute, AuthRoute } from '../lib/types';

export const ROUTE_TO_PATH: Record<AppRoute, string> = {
  today: '/today',
  dialer: '/dialer',
  contacts: '/contacts',
  history: '/call-history',
  followups: '/follow-ups',
  reminders: '/my-reminders',
  scripts: '/my-scripts',
  analytics: '/analytics',
  company: '/company-settings',
  providers: '/providers',
  compliance: '/compliance',
  team: '/team-and-targets',
  settings: '/settings',
};

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'today',
  '/today': 'today',
  '/dialer': 'dialer',
  '/contacts': 'contacts',
  '/call-history': 'history',
  '/history': 'history',
  '/follow-ups': 'followups',
  '/followups': 'followups',
  '/my-reminders': 'reminders',
  '/reminders': 'reminders',
  '/my-scripts': 'scripts',
  '/my-script': 'scripts',
  '/scripts': 'scripts',
  '/analytics': 'analytics',
  '/company-settings': 'company',
  '/company': 'company',
  '/providers': 'providers',
  '/compliance': 'compliance',
  '/team-and-targets': 'team',
  '/team': 'team',
  '/settings': 'settings',
};

export const AUTH_ROUTE_TO_PATH: Record<AuthRoute, string> = {
  login: '/login',
  setup: '/setup',
  'forgot-password': '/forgot-password',
  invite: '/invite',
  'reset-password': '/reset-password',
};

export const ADMIN_ONLY_ROUTES: Set<AppRoute> = new Set(['company', 'providers', 'team']);

export function normalizePath(pathname: string): string {
  return (pathname.replace(/\/+$/, '') || '/').toLowerCase();
}

export function resolveAppRoute(pathname: string): AppRoute {
  return PATH_TO_ROUTE[normalizePath(pathname)] || 'today';
}

export function resolveAuthRoute(pathname: string, search: string): AuthRoute {
  const params = new URLSearchParams(search);
  const path = normalizePath(pathname);
  if (path === '/setup' || path === '/register') return 'setup';
  if (path === '/forgot-password' || path === '/forgot') return 'forgot-password';
  if (path === '/invite' || params.has('invite')) return 'invite';
  if (path === '/reset-password' || path === '/reset' || params.has('reset')) return 'reset-password';
  return 'login';
}

export function useRouter() {
  const [route, setRouteState] = useState<AppRoute>(() => resolveAppRoute(window.location.pathname));
  const [authRoute, setAuthRouteState] = useState<AuthRoute>(() =>
    resolveAuthRoute(window.location.pathname, window.location.search)
  );

  const navigate = useCallback((target: AppRoute, replace = false) => {
    setRouteState(target);
    const targetPath = ROUTE_TO_PATH[target];
    if (normalizePath(window.location.pathname) !== targetPath) {
      if (replace) window.history.replaceState({}, '', targetPath);
      else window.history.pushState({}, '', targetPath);
    }
  }, []);

  const navigateAuth = useCallback((target: AuthRoute, replace = false) => {
    setAuthRouteState(target);
    const targetPath = AUTH_ROUTE_TO_PATH[target];
    const search = target === 'invite' || target === 'reset-password' ? window.location.search : '';
    const full = `${targetPath}${search}`;
    if (normalizePath(window.location.pathname) !== targetPath || (search && window.location.search !== search)) {
      if (replace) window.history.replaceState({}, '', full);
      else window.history.pushState({}, '', full);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRouteState(resolveAppRoute(window.location.pathname));
      setAuthRouteState(resolveAuthRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return { route, authRoute, navigate, navigateAuth, setAuthRouteState };
}
