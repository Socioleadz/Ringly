import React, { useEffect, useState } from 'react';
import { PhoneCall, ShieldCheck, KeyRound, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../hooks/useAuth';
import { useCompany } from '../hooks/useCompany';
import { AuthRoute, CompanyProfile, SafeUser, Workspace } from '../lib/types';

interface AuthScreenProps {
  route: AuthRoute;
  onNavigateAuth: (route: AuthRoute, replace?: boolean) => void;
  onAuthenticated: (accessToken: string, user: SafeUser, workspace: Workspace) => void;
}

function isSafeLogo(url?: string): boolean {
  if (!url) return false;
  if (/^https?:\/\//i.test(url)) return true;
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(url)) return true;
  return false;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ route, onNavigateAuth, onAuthenticated }) => {
  const params = new URLSearchParams(window.location.search);
  const inviteToken = params.get('invite') || params.get('token');
  const resetToken = params.get('reset') || params.get('token');

  const { login, register, forgotPassword, acceptInvitation, resetPassword, loading: busy } = useAuth();
  const { fetchPublicCompany } = useCompany();

  const [mfaPrompt, setMfaPrompt] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [initialized, setInitialized] = useState<boolean | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [name, setName] = useState('');
  const [companyNameInput, setCompanyNameInput] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetchPublicCompany();
        if (!active) return;
        const isInit = res?.initialized ?? Boolean(res?.company);
        setInitialized(isInit);
        if (res?.company) {
          setCompany(res.company as CompanyProfile);
          setCompanyNameInput(res.company.name || '');
        }
        // Automatically direct first-time uninitialized installs to /setup when on root or /login
        if (!isInit && route === 'login' && window.location.pathname === '/') {
          onNavigateAuth('setup', true);
        }
      } catch {
        if (active) setInitialized(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchPublicCompany, onNavigateAuth, route]);

  useEffect(() => {
    if (route !== 'forgot-password') {
      setForgotMessage(null);
    }
    if (route !== 'login') {
      setMfaPrompt(false);
    }
  }, [route]);

  const brandName = company?.name || 'Ringly';
  const brandLogo = isSafeLogo(company?.logoUrl) ? company?.logoUrl : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (route === 'login') {
        const res = await login({ email, password, totpCode: mfaPrompt ? totpCode : undefined });
        if (res.mfaRequired) {
          setMfaPrompt(true);
          toast.info('Enter your 6-digit authenticator code or recovery code.');
          return;
        }
        if (res.accessToken && res.user && res.workspace) {
          onAuthenticated(res.accessToken, res.user, res.workspace);
        }
      } else if (route === 'setup') {
        const res = await register({
          workspaceName: companyNameInput.trim(),
          workspaceType: 'COMPANY',
          name: name.trim(),
          email: email.trim(),
          password,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
        });
        toast.success(`Company "${res.workspace.name}" initialized.`);
        onAuthenticated(res.accessToken, res.user, res.workspace);
      } else if (route === 'forgot-password') {
        const res = await forgotPassword(email);
        setForgotMessage(res.message);
      } else if (route === 'invite' && inviteToken) {
        const res = await acceptInvitation({ token: inviteToken, name, password });
        toast.success('Invitation accepted. Welcome aboard.');
        onAuthenticated(res.accessToken, res.user, res.workspace);
      } else if (route === 'reset-password' && resetToken) {
        const res = await resetPassword({ token: resetToken, newPassword: password });
        toast.success(res.message);
        setPassword('');
        onNavigateAuth('login', true);
      } else if (route === 'invite' && !inviteToken) {
        toast.error('Missing invitation token in URL.');
      } else if (route === 'reset-password' && !resetToken) {
        toast.error('Missing password reset token in URL.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f6f7] dark:bg-[#000000] flex items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-[420px] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] p-7 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-7">
          {brandLogo ? (
            <img
              src={brandLogo}
              alt={brandName}
              className="w-8 h-8 rounded-lg object-cover border border-neutral-200 dark:border-neutral-700"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center">
              <PhoneCall className="w-4 h-4 text-white" />
            </div>
          )}
          <span
            className="text-lg font-bold tracking-tight text-neutral-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {brandName}
          </span>
        </div>

        <div className="mb-6">
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-white tracking-tight">
            {route === 'login' && 'Sign in'}
            {route === 'setup' && 'Initial setup'}
            {route === 'forgot-password' && 'Forgot password'}
            {route === 'invite' && 'Accept invitation'}
            {route === 'reset-password' && 'Reset password'}
          </h1>
          <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
            {route === 'login' && 'Enter your email and password to continue.'}
            {route === 'setup' && 'Create your company profile and administrator account.'}
            {route === 'forgot-password' && 'Request a password reset link from your server or Admin.'}
            {route === 'invite' && 'Complete your account using your single-use invitation link.'}
            {route === 'reset-password' && 'Updating your password revokes all existing sessions.'}
          </p>
        </div>

        {route === 'setup' && initialized === true && (
          <div className="mb-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            This installation is already initialized for {brandName}. Sign in or ask your administrator for an invitation link.
          </div>
        )}

        {forgotMessage && route === 'forgot-password' ? (
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0f0f0f] p-5 text-sm text-neutral-700 dark:text-neutral-300">
            <Mail className="w-4 h-4 mb-2 text-emerald-600 dark:text-emerald-400" />
            <p className="leading-relaxed">{forgotMessage}</p>
            <button
              type="button"
              onClick={() => {
                setForgotMessage(null);
                onNavigateAuth('login');
              }}
              className="mt-4 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {route === 'setup' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Company name
                </label>
                <input
                  required
                  value={companyNameInput}
                  onChange={(e) => setCompanyNameInput(e.target.value)}
                  placeholder="Acme Sales"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0f0f0f] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            )}

            {(route === 'setup' || route === 'invite') && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Full name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Taylor"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0f0f0f] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            )}

            {(route === 'login' || route === 'setup' || route === 'forgot-password') && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Email address
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0f0f0f] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            )}

            {route !== 'forgot-password' && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                  {route === 'reset-password' ? 'New password (min 8 chars)' : 'Password'}
                </label>
                <input
                  required
                  type="password"
                  minLength={route === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0f0f0f] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            )}

            {route === 'login' && mfaPrompt && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Authenticator or recovery code
                </label>
                <input
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0f0f0f] px-3.5 py-2.5 text-sm font-mono tabular-nums text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy
                ? 'Processing…'
                : route === 'login'
                ? 'Sign in'
                : route === 'setup'
                ? 'Create admin account'
                : route === 'forgot-password'
                ? 'Request reset'
                : route === 'invite'
                ? 'Activate account'
                : 'Update password'}
            </button>
          </form>
        )}

        <div className="mt-6 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
          {route === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => onNavigateAuth('setup')}
                className="hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                Initial setup
              </button>
              <button
                type="button"
                onClick={() => onNavigateAuth('forgot-password')}
                className="hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-neutral-900 dark:hover:text-white cursor-pointer"
            >
              Back to sign in
            </button>
          )}
        </div>

        <p className="mt-7 flex items-center gap-1.5 text-[11px] text-neutral-400 dark:text-neutral-500">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          Access tokens stay in memory only; refresh cookies are HttpOnly and CSRF-protected.
        </p>
      </div>
    </div>
  );
};
