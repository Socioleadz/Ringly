import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { createSocketConnection } from '../api/socketClient';
import type { AppRoute, AuthRoute, BootstrapPayload, ThemePreference } from '../lib/types';
import { sessionService } from '../services/session.service';
import { userService } from '../services/user.service';
import { applyThemePreference } from './usePWA';
import {
  ADMIN_ONLY_ROUTES,
  AUTH_ROUTE_TO_PATH,
  normalizePath,
  resolveAppRoute,
  resolveAuthRoute,
} from './useRouter';

export function useSession(options: {
  navigate: (target: AppRoute, replace?: boolean) => void;
  navigateAuth: (target: AuthRoute, replace?: boolean) => void;
  setAuthRouteState: (target: AuthRoute) => void;
  onSessionCleared?: () => void;
}) {
  const { navigate, navigateAuth, setAuthRouteState, onSessionCleared } = options;
  const [bootstrapping, setBootstrapping] = useState(true);
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));
  const socketRef = useRef<Socket | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const scheduleBootstrap = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void loadBootstrapRef.current();
    }, 350);
  }, []);
  const loadBootstrapRef = useRef<() => Promise<void>>(async () => {});

  const loadBootstrap = useCallback(async () => {
    try {
      const payload = await sessionService.bootstrap();
      setData(payload);
      if (payload.user.themePreference) {
        applyThemePreference(payload.user.themePreference);
        setIsDark(document.documentElement.classList.contains('dark'));
      }
      const isAdminUser = payload.user.role === 'ADMIN';
      const current = resolveAppRoute(window.location.pathname);
      if (!isAdminUser && ADMIN_ONLY_ROUTES.has(current)) {
        navigate('today', true);
      } else {
        const authPaths = new Set([
          '/login',
          '/setup',
          '/register',
          '/forgot-password',
          '/forgot',
          '/invite',
          '/reset-password',
          '/reset',
          '/',
        ]);
        if (authPaths.has(normalizePath(window.location.pathname))) {
          navigate('today', true);
        }
      }
    } catch {
      setData(null);
    }
  }, [navigate]);

  loadBootstrapRef.current = loadBootstrap;

  const connectSocket = useCallback(
    (token: string) => {
      socketRef.current?.disconnect();
      const skipBootstrapEvents = new Set(['CallerIDReserved', 'CallerIDReleased', 'CallStarted']);
      socketRef.current = createSocketConnection(token, {
        onEvent: (evt, payload) => {
          if (evt === 'ReminderDue') {
            const title = payload?.reminder?.title || payload?.notification?.title || 'Reminder due';
            toast.warning(`Reminder due: ${title}`);
          } else if (payload?.notification?.title) {
            toast.info(payload.notification.title);
          }
          if (!skipBootstrapEvents.has(evt)) {
            scheduleBootstrap();
          }
        },
        onServerDisconnect: () => {
          if (refreshTimerRef.current !== null) {
            window.clearTimeout(refreshTimerRef.current);
            refreshTimerRef.current = null;
          }
          sessionService.setToken(null);
          setData(null);
          onSessionCleared?.();
          navigateAuth('login', true);
          toast.error('Your session was revoked.');
        },
      });
    },
    [navigateAuth, onSessionCleared, scheduleBootstrap]
  );

  useEffect(() => {
    (async () => {
      try {
        const res = await sessionService.refresh();
        sessionService.setToken(res.accessToken);
        await loadBootstrap();
        connectSocket(res.accessToken);
      } catch {
        sessionService.setToken(null);
        setData(null);
        const resolved = resolveAuthRoute(window.location.pathname, window.location.search);
        setAuthRouteState(resolved);
        const p = normalizePath(window.location.pathname);
        if (p === '/' || !Object.values(AUTH_ROUTE_TO_PATH).includes(p)) {
          window.history.replaceState({}, '', AUTH_ROUTE_TO_PATH[resolved]);
        }
      } finally {
        setBootstrapping(false);
      }
    })();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => {
      const pref = localStorage.getItem('ringly-theme') || 'system';
      if (pref === 'system') {
        applyThemePreference('system');
        setIsDark(document.documentElement.classList.contains('dark'));
      }
    };
    mq.addEventListener('change', onMq);
    return () => {
      mq.removeEventListener('change', onMq);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      socketRef.current?.disconnect();
    };
  }, [connectSocket, loadBootstrap, setAuthRouteState]);

  const establishSession = useCallback(
    async (token: string) => {
      sessionService.setToken(token);
      await loadBootstrap();
      connectSocket(token);
      navigate('today', true);
    },
    [connectSocket, loadBootstrap, navigate]
  );

  const logout = useCallback(async () => {
    try {
      await sessionService.logout();
    } catch {
      // ignore
    }
    socketRef.current?.disconnect();
    sessionService.setToken(null);
    setData(null);
    onSessionCleared?.();
    navigateAuth('login', true);
    toast.success('Signed out and client caches cleared.');
  }, [navigateAuth, onSessionCleared]);

  const toggleQuickTheme = useCallback(async () => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    applyThemePreference(next);
    setIsDark(next === 'dark');
    try {
      await userService.updateMe({ themePreference: next });
    } catch {
      // keep local preference
    }
  }, [isDark]);

  return {
    bootstrapping,
    data,
    isAuthenticated: Boolean(data && sessionService.getToken()),
    isDark,
    loadBootstrap,
    establishSession,
    logout,
    toggleQuickTheme,
  };
}
