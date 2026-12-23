import { useCallback, useEffect, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell';
import { OfflineIndicator } from './components/PWAWidgets';
import { useFollowUps } from './hooks/useFollowUps';
import { ADMIN_ONLY_ROUTES, useRouter } from './hooks/useRouter';
import { useSession } from './hooks/useSession';
import type { Contact } from './lib/types';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuthPage } from './pages/AuthPage';
import { CallHistoryPage } from './pages/CallHistoryPage';
import { CompanySettingsPage } from './pages/CompanySettingsPage';
import { CompliancePage } from './pages/CompliancePage';
import { ContactsPage } from './pages/ContactsPage';
import { DialerPage } from './pages/DialerPage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { RemindersPage } from './pages/RemindersPage';
import { ScriptsPage } from './pages/ScriptsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TeamAndTargetsPage } from './pages/TeamAndTargetsPage';
import { TodayPage } from './pages/TodayPage';

export default function App() {
  const { route, authRoute, navigate, navigateAuth, setAuthRouteState } = useRouter();
  const { updateFollowUp } = useFollowUps();
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [inActiveCall, setInActiveCall] = useState(false);

  const handleSessionCleared = useCallback(() => {
    setSelectedContact(null);
    setInActiveCall(false);
  }, []);

  const {
    bootstrapping,
    data,
    isAuthenticated,
    isDark,
    loadBootstrap,
    establishSession,
    logout,
    toggleQuickTheme,
  } = useSession({
    navigate,
    navigateAuth,
    setAuthRouteState,
    onSessionCleared: handleSessionCleared,
  });

  useEffect(() => {
    if (route !== 'dialer' && inActiveCall) {
      setInActiveCall(false);
    }
  }, [route, inActiveCall]);

  useEffect(() => {
    if (data && data.user.role !== 'ADMIN' && ADMIN_ONLY_ROUTES.has(route)) {
      navigate('today', true);
    }
  }, [data, route, navigate]);

  const handleRefresh = useCallback(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleCallContact = useCallback(
    (contact: Contact) => {
      setSelectedContact(contact);
      navigate('dialer');
    },
    [navigate]
  );

  const handleCompleteFollowUp = useCallback(
    async (id: string) => {
      await updateFollowUp(id, { status: 'completed' });
      void loadBootstrap();
    },
    [updateFollowUp, loadBootstrap]
  );

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f6f6f7] dark:bg-[#000000] text-neutral-500 dark:text-neutral-400">
        <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shadow-sm">
          <PhoneCall className="w-4 h-4 text-white" />
        </div>
        <p className="text-xs font-medium">Loading workspace…</p>
      </div>
    );
  }

  if (!data || !isAuthenticated) {
    return (
      <>
        <Toaster position="top-right" richColors />
        <AuthPage
          route={authRoute}
          onNavigateAuth={navigateAuth}
          onAuthenticated={(token) => void establishSession(token)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = data.user.role === 'ADMIN';
  const hideChrome = route === 'dialer' && inActiveCall;

  return (
    <>
      <Toaster position="top-right" richColors />
      <AppShell
        data={data}
        route={route}
        hideChrome={hideChrome}
        isDark={isDark}
        onNavigate={(target) => navigate(target)}
        onLogout={() => void logout()}
        onToggleTheme={() => void toggleQuickTheme()}
        onRefresh={handleRefresh}
      >
        {route === 'today' && (
          <TodayPage
            data={data}
            onNavigate={(r) => navigate(r)}
            onStartCallingContact={handleCallContact}
            onCompleteFollowUp={(id) => void handleCompleteFollowUp(id)}
          />
        )}
        {route === 'dialer' && (
          <DialerPage
            data={data}
            selectedContact={selectedContact}
            onSelectContact={setSelectedContact}
            onRefresh={handleRefresh}
            onOpenScripts={() => navigate('scripts')}
            onCallActiveChange={setInActiveCall}
          />
        )}
        {route === 'contacts' && (
          <ContactsPage
            data={data}
            onRefresh={handleRefresh}
            onCallContact={handleCallContact}
          />
        )}
        {route === 'history' && <CallHistoryPage data={data} />}
        {route === 'followups' && <FollowUpsPage data={data} onRefresh={handleRefresh} />}
        {route === 'reminders' && <RemindersPage data={data} onRefresh={handleRefresh} />}
        {route === 'scripts' && <ScriptsPage data={data} onRefresh={handleRefresh} />}
        {route === 'analytics' && <AnalyticsPage data={data} />}
        {route === 'company' && isAdmin && (
          <CompanySettingsPage data={data} onRefresh={handleRefresh} />
        )}
        {route === 'providers' && isAdmin && (
          <ProvidersPage data={data} onRefresh={handleRefresh} />
        )}
        {route === 'compliance' && <CompliancePage data={data} onRefresh={handleRefresh} />}
        {route === 'team' && isAdmin && (
          <TeamAndTargetsPage data={data} onRefresh={handleRefresh} />
        )}
        {route === 'settings' && <SettingsPage data={data} onRefresh={handleRefresh} />}
      </AppShell>
    </>
  );
}
