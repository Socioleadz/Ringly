import React, { useState } from 'react';
import {
  PhoneCall,
  LayoutDashboard,
  Users,
  History,
  Clock,
  BarChart3,
  Radio,
  ShieldCheck,
  UserCog,
  Settings,
  Bell,
  BellRing,
  Building2,
  LogOut,
  Menu,
  X,
  FileText,
  Sun,
  Moon,
  ChevronRight,
} from 'lucide-react';
import { useNotifications } from '../../hooks/useNotifications';
import { ROUTE_TO_PATH } from '../../hooks/useRouter';
import type { AppRoute, BootstrapPayload } from '../../lib/types';
import { OfflineIndicator, PWAInstallButton } from '../PWAWidgets';
import { UserAvatar } from '../AudioPlayerModal';

function isSafeDisplayLogo(url?: string): boolean {
  if (!url) return false;
  if (/^https?:\/\//i.test(url)) return true;
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(url)) return true;
  return false;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  count?: number;
  urgent?: boolean;
}

interface AppShellProps {
  data: BootstrapPayload;
  route: AppRoute;
  hideChrome: boolean;
  isDark: boolean;
  onNavigate: (target: AppRoute) => void;
  onLogout: () => void;
  onToggleTheme: () => void;
  onRefresh: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  data,
  route,
  hideChrome,
  isDark,
  onNavigate,
  onLogout,
  onToggleTheme,
  onRefresh,
  children,
}) => {
  const { markAllRead } = useNotifications();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isAdmin = data.user.role === 'ADMIN';
  const companyName = data.company?.name || data.workspace.name || 'Ringly';
  const companyLogo = isSafeDisplayLogo(data.company?.logoUrl) ? data.company?.logoUrl : undefined;
  const unreadNotifs = data.notifications.filter((n) => !n.read).length;
  const pendingFollowUpsCount = data.followUps.filter((f) => f.status === 'pending').length;
  const nowMs = Date.now();
  const activeReminders = (data.reminders || []).filter((r) => r.status === 'pending');
  const overdueRemindersCount = activeReminders.filter((r) => new Date(r.dueAt).getTime() < nowMs).length;

  const workspaceNav: NavItem[] = [
    { id: 'today', label: 'Today', icon: LayoutDashboard },
    { id: 'dialer', label: 'Dialer', icon: PhoneCall },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'history', label: 'Call History', icon: History },
    { id: 'followups', label: 'Follow-ups', icon: Clock, count: pendingFollowUpsCount || undefined },
    {
      id: 'reminders',
      label: 'My Reminders',
      icon: BellRing,
      count: activeReminders.length || undefined,
      urgent: overdueRemindersCount > 0,
    },
    { id: 'scripts', label: 'My Scripts', icon: FileText },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  const systemNav: NavItem[] = (
    [
      { id: 'company', label: 'Company Settings', icon: Building2, adminOnly: true },
      { id: 'providers', label: 'Providers', icon: Radio, adminOnly: true },
      { id: 'compliance', label: 'Compliance', icon: ShieldCheck },
      { id: 'team', label: 'Team & Targets', icon: UserCog, adminOnly: true },
      { id: 'settings', label: 'Settings', icon: Settings },
    ] as NavItem[]
  ).filter((item) => !item.adminOnly || isAdmin);

  const activeNavLabel = [...workspaceNav, ...systemNav].find((n) => n.id === route)?.label || 'Today';

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = route === item.id;
    return (
      <a
        key={item.id}
        href={ROUTE_TO_PATH[item.id]}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(item.id);
          setMobileNavOpen(false);
        }}
        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
          active
            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-neutral-100'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              active ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400 dark:text-neutral-500'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.count !== undefined && item.count > 0 && (
          <span
            className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
              item.urgent
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                : active
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-neutral-400 dark:text-neutral-500'
            }`}
          >
            {item.count}
          </span>
        )}
      </a>
    );
  };

  return (
    <div className="min-h-screen bg-[#f6f6f7] dark:bg-[#000000] text-neutral-900 dark:text-neutral-100 flex">
      {!hideChrome && mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {!hideChrome && (
        <aside
          className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[248px] shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] flex flex-col justify-between transition-transform lg:translate-x-0 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex flex-col min-h-0">
            <div className="h-14 px-5 border-b border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between">
              <a
                href={ROUTE_TO_PATH.today}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('today');
                }}
                className="flex items-center gap-2.5 min-w-0 cursor-pointer"
              >
                {companyLogo ? (
                  <img
                    src={companyLogo}
                    alt={companyName}
                    className="w-7 h-7 rounded-lg object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center shadow-xs shrink-0">
                    <PhoneCall className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
                <span
                  className="text-[16px] font-bold tracking-tight text-neutral-900 dark:text-white truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {companyName}
                </span>
              </a>
              <button
                type="button"
                className="lg:hidden p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="p-3 space-y-5 overflow-y-auto">
              <div className="space-y-0.5">
                <p className="px-3 mb-1.5 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                  Workspace
                </p>
                {workspaceNav.map(renderNavButton)}
              </div>

              <div className="space-y-0.5 pt-2 border-t border-neutral-200/70 dark:border-neutral-800/80">
                <p className="px-3 mb-1.5 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                  {isAdmin ? 'Administration' : 'Account'}
                </p>
                {systemNav.map(renderNavButton)}
              </div>
            </nav>
          </div>

          <div className="p-3.5 border-t border-neutral-200/80 dark:border-neutral-800 bg-neutral-50 dark:bg-[#050505]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 cursor-pointer"
              >
                <UserAvatar name={data.user.name} size="sm" tone={isAdmin ? 'emerald' : 'slate'} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-neutral-900 dark:text-white truncate">
                    {data.user.name}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {isAdmin ? 'Admin' : 'Sales Rep'} · {companyName}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer shrink-0 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {!hideChrome && (
          <header className="sticky top-0 z-30 h-14 px-4 sm:px-7 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#0a0a0a]/95 backdrop-blur-md flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-1.5 text-[13px] text-neutral-500 dark:text-neutral-400 truncate whitespace-nowrap">
                <span className="hidden sm:inline">{companyName}</span>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline text-neutral-300 dark:text-neutral-700" />
                <span className="font-semibold text-neutral-900 dark:text-white">{activeNavLabel}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 relative">
              <PWAInstallButton compact />

              {route !== 'dialer' && (
                <button
                  type="button"
                  onClick={() => onNavigate('dialer')}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Open Dialer
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('reminders')}
                title="My private reminders"
                aria-label="My private reminders"
                className="relative p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer transition-colors"
              >
                <BellRing className="w-4 h-4" />
                {overdueRemindersCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                    {overdueRemindersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label="Toggle color theme"
                className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer transition-colors"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 top-12 w-80 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-3 space-y-2 z-50">
                    <div className="flex items-center justify-between px-2 py-1 border-b border-neutral-100 dark:border-neutral-800">
                      <span className="text-xs font-semibold text-neutral-900 dark:text-white">
                        Notifications
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await markAllRead();
                          setNotifOpen(false);
                          onRefresh();
                        }}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                      {data.notifications.length === 0 ? (
                        <p className="p-4 text-center text-xs text-neutral-500">All caught up.</p>
                      ) : (
                        data.notifications.slice(0, 10).map((n) => (
                          <div key={n.id} className="p-2.5 text-xs">
                            <p
                              className={`font-medium ${
                                n.read
                                  ? 'text-neutral-600 dark:text-neutral-400'
                                  : 'text-neutral-900 dark:text-white'
                              }`}
                            >
                              {n.title}
                            </p>
                            <p className="text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
                              {n.message}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </header>
        )}

        <main
          className={
            hideChrome
              ? 'flex-1 w-full min-h-screen bg-[#000000]'
              : `flex-1 w-full mx-auto ${
                  route === 'dialer' ? 'p-4 sm:p-6 max-w-[1600px]' : 'p-4 sm:p-7 max-w-[1440px]'
                }`
          }
        >
          {children}
        </main>
      </div>

      {!hideChrome && <OfflineIndicator />}
    </div>
  );
};
