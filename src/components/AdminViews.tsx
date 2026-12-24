import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Copy,
  Check,
  KeyRound,
  Plus,
  Ban,
  Unlock,
  AlertTriangle,
  Pencil,
  Trash2,
  Target,
  UserPlus,
  Users,
  History,
  X,
  Lock,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useProviders } from '../hooks/useProviders';
import { useCalls } from '../hooks/useCalls';
import { useSuppression } from '../hooks/useSuppression';
import { useCompliance } from '../hooks/useCompliance';
import { useUser } from '../hooks/useUser';
import { useTargets } from '../hooks/useTargets';
import { applyThemePreference } from '../hooks/usePWA';
import { BootstrapPayload, ProviderView, SafeUser, ThemePreference } from '../lib/types';
import { PWAInstallButton } from './PWAWidgets';
import { UserAvatar } from './AudioPlayerModal';
import { NumericInput } from './NumericInput';

const COMMON_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

// --- PROVIDERS, CAPABILITY REGISTRY, CALLER IDS & RESERVATIONS (Admin) ---
export const ProvidersView: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const { updateProvider, verifyProvider, clearCredentials, createCallerId } = useProviders();
  const { manualReleaseReservation } = useCalls();
  const [configProvider, setConfigProvider] = useState<ProviderView | null>(null);
  const [credFields, setCredFields] = useState<Record<string, string>>({});
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [showAddNumber, setShowAddNumber] = useState(false);
  const [numForm, setNumForm] = useState({ providerConnectionId: data.providers[0]?.id || '', phone: '', label: '', countries: 'US,CA,GB' });

  const saveProviderCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configProvider) return;
    try {
      const res = await updateProvider(configProvider.id, { credentials: credFields });
      if (res.provider.status === 'connected') {
        toast.success(`${configProvider.displayName} credentials encrypted and verified live.`);
      } else {
        toast.error(res.provider.lastError || `${configProvider.displayName} saved, but live verification failed.`);
      }
      setConfigProvider(null);
      setCredFields({});
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleVerify = async (p: ProviderView) => {
    setVerifyingId(p.id);
    try {
      const res = await verifyProvider(p.id);
      if (res.verified) {
        toast.success(`${p.displayName} verified${res.accountLabel ? `: ${res.accountLabel}` : '.'}`);
      } else {
        toast.error(res.error || `${p.displayName} verification failed.`);
      }
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleClearKeys = async (p: ProviderView) => {
    try {
      await clearCredentials(p.id);
      toast.success(`${p.displayName} credentials removed.`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear credentials.');
    }
  };

  const copyWebhookUrl = async (path: string) => {
    const full = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(full);
      toast.success('Webhook URL copied.');
    } catch {
      toast.error('Could not copy webhook URL.');
    }
  };

  const registerCallerId = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createCallerId({
        providerConnectionId: numForm.providerConnectionId,
        phone: numForm.phone,
        label: numForm.label,
        permittedCountries: numForm.countries.split(',').map((s) => s.trim().toUpperCase()).filter((s) => s.length === 2),
        isSharedPool: true,
        approvedForOutbound: true,
      });
      toast.success('Caller ID registered and approved.');
      setShowAddNumber(false);
      setNumForm({ ...numForm, phone: '', label: '' });
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to register number.');
    }
  };

  const manualRelease = async (reservationId: string) => {
    try {
      await manualReleaseReservation(reservationId, 'Verified call terminated in provider console');
      toast.success('Reservation manually released and audited.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Release failed.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            SignalWire (primary), Twilio, Telnyx, Plivo & Vonage · Credentials encrypted with AES-256-GCM
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Providers & Caller IDs
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowAddNumber(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer self-start"
        >
          <Plus className="w-3.5 h-3.5" /> Register Caller ID
        </button>
      </div>

      {/* Configured Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.providers.map((p) => {
          const cap = data.capabilities.find((c) => c.providerId === p.providerId);
          const statusColor =
            p.status === 'connected'
              ? 'text-emerald-600 dark:text-emerald-400'
              : p.status === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-neutral-500';
          return (
            <div key={p.id} className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">{p.displayName}</h2>
                  <span className="text-[11px] font-medium text-neutral-500 capitalize">{cap?.tier}</span>
                </div>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Live · <span className={`font-medium capitalize ${statusColor}`}>{p.status}</span> ·{' '}
                  {p.hasCredentials ? `${p.credentialFieldsConfigured.length} field(s) stored` : 'Not configured'}
                </p>
                {p.lastError && (
                  <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400 leading-snug">{p.lastError}</p>
                )}
                <div className="mt-2 space-y-1 text-[11px] text-neutral-600 dark:text-neutral-400 font-mono">
                  <button type="button" onClick={() => copyWebhookUrl(p.webhookUrlPath)} className="flex items-center gap-1 hover:text-emerald-500 cursor-pointer truncate max-w-full">
                    <Copy className="w-3 h-3 shrink-0" /> Event: {p.webhookUrlPath}
                  </button>
                  <button type="button" onClick={() => copyWebhookUrl(p.answerUrlPath || `${p.webhookUrlPath}/answer`)} className="flex items-center gap-1 hover:text-emerald-500 cursor-pointer truncate max-w-full">
                    <Copy className="w-3 h-3 shrink-0" /> Answer: {p.answerUrlPath || `${p.webhookUrlPath}/answer`}
                  </button>
                  <button type="button" onClick={() => copyWebhookUrl(`${p.webhookUrlPath}/recording`)} className="flex items-center gap-1 hover:text-emerald-500 cursor-pointer truncate max-w-full">
                    <Copy className="w-3 h-3 shrink-0" /> Rec: {`${p.webhookUrlPath}/recording`}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800 flex-wrap">
                <span className="text-xs text-neutral-500 font-mono">
                  Geo: {p.geoPermissionsConfigured.join(', ')}
                </span>
                <div className="flex items-center gap-3">
                  {p.hasCredentials && (
                    <>
                      <button
                        type="button"
                        disabled={verifyingId === p.id}
                        onClick={() => handleVerify(p)}
                        className="text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {verifyingId === p.id ? 'Verifying…' : 'Verify'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleClearKeys(p)}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setConfigProvider(p);
                      setCredFields({});
                    }}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Configure keys
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Capability Registry */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
            Verified Provider Capability Registry
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">WebRTC Browser SDK</th>
                <th className="px-4 py-3">Webhook Signature</th>
                <th className="px-4 py-3">Rec Pause</th>
                <th className="px-4 py-3">Rec Stop</th>
                <th className="px-4 py-3">Spend Cap</th>
                <th className="px-4 py-3">Key Limitation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {data.capabilities.map((c) => (
                <tr key={c.providerId} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                  <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">{c.displayName}</td>
                  <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{c.webrtcSdk}</td>
                  <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-400">{c.webhookSigningAlgorithm}</td>
                  <td className="px-4 py-3">{c.supportsRecordPause ? 'Yes' : 'Stop only'}</td>
                  <td className="px-4 py-3">{c.supportsRecordStop ? 'Yes' : 'No'}</td>
                  <td className="px-4 py-3">{c.supportsProviderSpendCap ? 'Yes' : 'App-side'}</td>
                  <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 max-w-xs">{c.limitations[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Reservations */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
            Active & Uncertain Reservations ({data.reservations.length})
          </h2>
        </div>
        {data.reservations.length === 0 ? (
          <p className="p-5 text-xs text-neutral-500">All caller IDs and destinations are currently clear.</p>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {data.reservations.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono text-neutral-900 dark:text-neutral-100 font-medium">
                    {r.state.toUpperCase()} · {r.destinationE164} · {r.providerId} · Hold ${r.heldAmountUsd.toFixed(2)}
                  </p>
                  <p className="text-neutral-500 mt-0.5">
                    Reservation {r.id} · Expires {new Date(r.expiresAt).toLocaleTimeString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => manualRelease(r.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 px-3 py-1.5 font-medium cursor-pointer self-start"
                >
                  <Unlock className="w-3.5 h-3.5" /> Admin manual release
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Caller ID Numbers Table */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Registered Caller IDs ({data.callerIds.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] uppercase tracking-wide text-neutral-500">
                <th className="px-5 py-3">Number & Label</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Live State</th>
                <th className="px-4 py-3">Permitted Countries</th>
                <th className="px-4 py-3">Pool</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {data.callerIds.map((c) => (
                <tr key={c.id}>
                  <td className="px-5 py-3">
                    <p className="font-mono font-medium text-neutral-900 dark:text-neutral-100">{c.phoneE164}</p>
                    <p className="text-neutral-500">{c.label}</p>
                  </td>
                  <td className="px-4 py-3 capitalize">{c.providerId}</td>
                  <td className="px-4 py-3 font-medium">
                    <span className={c.availability === 'AVAILABLE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                      {c.availability}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">{c.permittedCountries.join(', ')}</td>
                  <td className="px-4 py-3">Global workspace pool</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {configProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" onClick={() => setConfigProvider(null)}>
          <form onSubmit={saveProviderCreds} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              Configure {configProvider.displayName}
            </h2>
            <p className="text-xs text-neutral-500">
              Credentials are encrypted server-side using AES-256-GCM and verified against {configProvider.displayName} before activation. Leave a field blank to keep its existing stored value.
            </p>
            {(configProvider.requiredCredentialFields || []).map((field) => {
              const configured = configProvider.credentialFieldsConfigured.includes(field.key);
              return (
                <div key={field.key}>
                  <label className="flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    <span>
                      {field.label}
                      {field.required ? ' *' : ''}
                    </span>
                    {configured && <span className="text-[11px] text-emerald-600 dark:text-emerald-400">Saved</span>}
                  </label>
                  {field.multiline ? (
                    <textarea
                      rows={5}
                      placeholder={field.placeholder}
                      value={credFields[field.key] || ''}
                      onChange={(e) => setCredFields({ ...credFields, [field.key]: e.target.value })}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-xs font-mono"
                    />
                  ) : (
                    <input
                      type={field.secret ? 'password' : 'text'}
                      placeholder={field.placeholder}
                      value={credFields[field.key] || ''}
                      onChange={(e) => setCredFields({ ...credFields, [field.key]: e.target.value })}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono"
                    />
                  )}
                </div>
              );
            })}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfigProvider(null)} className="px-3 py-2 text-xs text-neutral-500 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">Encrypt, Save & Verify</button>
            </div>
          </form>
        </div>
      )}

      {showAddNumber && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4" onClick={() => setShowAddNumber(false)}>
          <form onSubmit={registerCallerId} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">Register Caller ID Number</h2>
            <select value={numForm.providerConnectionId} onChange={(e) => setNumForm({ ...numForm, providerConnectionId: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
              {data.providers.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
            </select>
            <input required type="tel" placeholder="+14155550123" value={numForm.phone} onChange={(e) => setNumForm({ ...numForm, phone: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono" />
            <input required type="text" placeholder="Label (e.g. Sales East US)" value={numForm.label} onChange={(e) => setNumForm({ ...numForm, label: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
            <input required type="text" placeholder="Permitted ISO-2 countries (US,CA,GB)" value={numForm.countries} onChange={(e) => setNumForm({ ...numForm, countries: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddNumber(false)} className="px-3 py-2 text-xs text-neutral-500 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">Register</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- COMPLIANCE, SUPPRESSION, SPENDING CAPS & RECORDING POLICIES ---
export const ComplianceView: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const { addSuppression: createSuppression, removeSuppression: deleteSuppression } = useSuppression();
  const { updateSettings, updateRecordingPolicy } = useCompliance();
  const isAdmin = data.user.role === 'ADMIN';
  const [phoneInput, setPhoneInput] = useState('');
  const [reason, setReason] = useState('ASKED_NOT_TO_CALL');
  const [wsCap, setWsCap] = useState<number>(data.workspace.settings.workspaceDailySpendCapUsd);
  const [userCap, setUserCap] = useState<number>(data.workspace.settings.userDailySpendCapUsd);
  const [capsValid, setCapsValid] = useState({ ws: true, user: true });
  const [startHr, setStartHr] = useState(data.workspace.settings.callingHoursStart);
  const [endHr, setEndHr] = useState(data.workspace.settings.callingHoursEnd);

  const addSuppression = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createSuppression({ phone: phoneInput, reason });
      setPhoneInput('');
      toast.warning('Number added to suppression list immediately.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add suppression entry.');
    }
  };

  const removeSuppression = async (id: string) => {
    try {
      await deleteSuppression(id, 'Admin verified written consent to re-contact');
      toast.success('Suppression entry removed and audited.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Removal failed.');
    }
  };

  const saveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capsValid.ws || !capsValid.user || wsCap < 0 || userCap < 0) {
      toast.error('Please enter valid non-negative spending caps.');
      return;
    }
    try {
      await updateSettings({
        settings: {
          workspaceDailySpendCapUsd: wsCap,
          userDailySpendCapUsd: userCap,
          callingHoursStart: startHr,
          callingHoursEnd: endHr,
        },
      });
      toast.success('Spending caps & calling hours updated.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update settings.');
    }
  };

  const togglePolicy = async (id: string, enabled: boolean) => {
    try {
      await updateRecordingPolicy(id, { enabled });
      toast.success('Recording policy version incremented and audited.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
          Backend-enforced guardrails · Applies before any call reaches a telephony provider
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
          Compliance & Safeguards
        </h1>
      </div>

      {/* Suppression List */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
          <Ban className="w-4 h-4 text-rose-600" />
          Suppression List (Do Not Call · {data.suppression.length})
        </h2>
        <form onSubmit={addSuppression} className="flex flex-col sm:flex-row gap-2">
          <input
            required
            type="tel"
            placeholder="+18005550199"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono"
          />
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-xs">
            <option value="ASKED_NOT_TO_CALL">Asked not to call</option>
            <option value="OPT_OUT">Opt out</option>
            <option value="LEGAL_BLOCK">Legal block</option>
            <option value="ADMIN_BLOCK">Admin block</option>
          </select>
          <button type="submit" className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">
            Block number
          </button>
        </form>
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-xs">
          {data.suppression.map((s) => (
            <div key={s.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="font-mono font-medium text-neutral-900 dark:text-neutral-100">{s.phoneE164} · {s.reason}</p>
                <p className="text-neutral-500">Added by {s.addedByName} · {s.note}</p>
              </div>
              {isAdmin && !s.externalLegalBlock && (
                <button type="button" onClick={() => removeSuppression(s.id)} className="text-xs text-neutral-500 hover:text-rose-600 cursor-pointer">
                  Remove (audited)
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {isAdmin && (
        <>
          <form onSubmit={saveLimits} className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Spending Caps & Calling Hours</h2>
              <button
                type="button"
                onClick={async () => {
                  await updateSettings({
                    outboundSuspended: !data.workspace.outboundSuspended,
                    outboundSuspendedReason: 'Admin emergency toggle',
                  });
                  onRefresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 cursor-pointer self-start"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {data.workspace.outboundSuspended ? 'Resume outbound calling' : 'Suspend all outbound'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <NumericInput
                label="Company Daily Cap ($)"
                prefix="$"
                value={wsCap}
                onChange={setWsCap}
                min={0}
                max={100000}
                step={0.5}
                integer={false}
                onValidityChange={(v) => setCapsValid((p) => ({ ...p, ws: v }))}
              />
              <NumericInput
                label="User Daily Cap ($)"
                prefix="$"
                value={userCap}
                onChange={setUserCap}
                min={0}
                max={50000}
                step={0.5}
                integer={false}
                onValidityChange={(v) => setCapsValid((p) => ({ ...p, user: v }))}
              />
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Calling Start (HH:mm)</label>
                <input type="text" value={startHr} onChange={(e) => setStartHr(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">Calling End (HH:mm)</label>
                <input type="text" value={endHr} onChange={(e) => setEndHr(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono" />
              </div>
            </div>
            <button type="submit" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">
              Save policies
            </button>
          </form>

          <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Versioned Recording Consent Policies</h2>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-xs">
              {data.recordingPolicies.map((pol) => (
                <div key={pol.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {pol.jurisdiction} · v{pol.version} · {pol.consentMethod}
                    </p>
                    <p className="text-neutral-600 dark:text-neutral-400 mt-0.5">{pol.label}</p>
                    <p className="text-neutral-500 mt-0.5">{pol.legalApprovalNote}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePolicy(pol.id, !pol.enabled)}
                    className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer self-start ${
                      pol.enabled
                        ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    {pol.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};

// --- TEAM, DAILY TARGETS, USER EDIT (NO name/timezone edit by Admin!), DELETE, INVITATIONS & AUDIT ---
export const TeamView: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const { adminUpdateUser, deleteUser, inviteUser, generateResetLink } = useUser();
  const { bulkAssignTargets } = useTargets();
  const [tab, setTab] = useState<'members' | 'invites' | 'audit'>('members');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'USER' | 'ADMIN'>('USER');
  const [manualLink, setManualLink] = useState<{ label: string; url: string } | null>(null);
  const [offboardLog, setOffboardLog] = useState<string[] | null>(null);

  // Bulk daily target assignment (validated integers)
  const [bulkCalls, setBulkCalls] = useState<number>(30);
  const [bulkMeetings, setBulkMeetings] = useState<number>(3);
  const [bulkValid, setBulkValid] = useState({ calls: true, meetings: true });
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Edit user modal state — Admin CANNOT edit name or timezone!
  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);
  const [editForm, setEditForm] = useState({
    jobTitle: '',
    role: 'USER' as 'ADMIN' | 'USER',
    status: 'ACTIVE' as 'ACTIVE' | 'DEACTIVATED',
    dailyTarget: 30,
    dailyMeetingTarget: 3,
    assignedCallerIdIds: [] as string[],
  });
  const [editValid, setEditValid] = useState({ calls: true, meetings: true });
  const [savingUser, setSavingUser] = useState(false);

  // Safe soft-delete confirmation modal
  const [deletingUser, setDeletingUser] = useState<SafeUser | null>(null);
  const [reassignTo, setReassignTo] = useState<string>('');
  const [deletingBusy, setDeletingBusy] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const userStats = useMemo(() => {
    const map = new Map<string, { todayCalls: number; totalCalls: number; recordings: number; assignedLines: number }>();
    for (const u of data.users) {
      const userCalls = data.calls.filter((c) => c.userId === u.id);
      const todayCalls = userCalls.filter((c) => new Date(c.startedAt).toISOString().slice(0, 10) === todayIso).length;
      const recordings = userCalls.filter(
        (c) => c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
      ).length;
      const assignedLines = data.callerIds.filter((cid) => cid.isSharedPool || cid.assignedUserIds.includes(u.id)).length;
      map.set(u.id, { todayCalls, totalCalls: userCalls.length, recordings, assignedLines });
    }
    return map;
  }, [data.users, data.calls, data.callerIds, todayIso]);

  const openEditModal = (u: SafeUser) => {
    setEditingUser(u);
    const assigned = data.callerIds
      .filter((c) => c.assignedUserIds.includes(u.id))
      .map((c) => c.id);
    setEditForm({
      jobTitle: u.jobTitle || '',
      role: u.role,
      status: u.status === 'DEACTIVATED' ? 'DEACTIVATED' : 'ACTIVE',
      dailyTarget: u.dailyTarget ?? 30,
      dailyMeetingTarget: u.dailyMeetingTarget ?? 3,
      assignedCallerIdIds: assigned,
    });
    setEditValid({ calls: true, meetings: true });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editValid.calls || !editValid.meetings) {
      toast.error('Please enter valid daily target numbers.');
      return;
    }
    setSavingUser(true);
    try {
      // STRICT RBAC: Never send `name` or `timezone` from Admin edit modal
      await adminUpdateUser(editingUser.id, {
        jobTitle: editForm.jobTitle,
        role: editForm.role,
        status: editForm.status,
        dailyTarget: editForm.dailyTarget,
        dailyMeetingTarget: editForm.dailyMeetingTarget,
        assignedCallerIdIds: editForm.assignedCallerIdIds,
      });
      toast.success(`Updated ${editingUser.name} and synced daily targets.`);
      setEditingUser(null);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setDeletingBusy(true);
    try {
      const res = await deleteUser(deletingUser.id, reassignTo || null);
      if (res.stepsCompleted) setOffboardLog(res.stepsCompleted);
      toast.warning(`${deletingUser.name} removed and sessions revoked. Historical snapshots preserved.`);
      setDeletingUser(null);
      setReassignTo('');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleBulkTarget = async (applyToAll: boolean) => {
    if (!bulkValid.calls || !bulkValid.meetings) {
      toast.error('Please enter valid target numbers.');
      return;
    }
    if (!applyToAll && selectedUserIds.length === 0) {
      toast.error('Select at least one member or choose "Apply to All Active".');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await bulkAssignTargets({
        callTarget: bulkCalls,
        meetingTarget: bulkMeetings,
        ...(applyToAll ? {} : { userIds: selectedUserIds }),
      });
      toast.success(
        `Assigned ${bulkCalls} calls/day & ${bulkMeetings} meetings/day to ${res.updatedUsers} user(s).`
      );
      setSelectedUserIds([]);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk target assignment failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await inviteUser({ email: inviteEmail, name: inviteName, role: inviteRole });
      setInviteEmail('');
      setInviteName('');
      if (res.manualInviteLink) {
        setManualLink({ label: 'One-time Invitation Link (expires in 1 hour)', url: res.manualInviteLink });
      }
      toast.success('Invitation created and audited.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invitation failed.');
    }
  };

  const handleResetLink = async (userId: string) => {
    try {
      const res = await generateResetLink(userId);
      setManualLink({ label: 'One-time Password Reset Link (sessions revoked immediately)', url: res.manualResetLink });
      toast.success('Reset link generated and existing sessions revoked.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate reset link.');
    }
  };

  const toggleSelectUser = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const activeUsers = data.users.filter((u) => u.status === 'ACTIVE');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Manage members, roles, daily targets, line assignments & audit logs
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Team & Daily Targets
          </h1>
        </div>
        <div className="inline-flex p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 gap-0.5 self-start">
          {([
            ['members', 'Members & Targets', Users],
            ['invites', 'Invitations', UserPlus],
            ['audit', 'Audit Log', History],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                tab === key
                  ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {manualLink && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/35 p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">{manualLink.label}</p>
            <p className="text-xs font-mono text-emerald-800 dark:text-emerald-300 truncate mt-0.5">{manualLink.url}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(manualLink.url);
                toast.success('Copied one-time link to clipboard.');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
            <button type="button" onClick={() => setManualLink(null)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {offboardLog && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 p-4 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-amber-900 dark:text-amber-200">Offboarding checklist completed:</p>
            <button type="button" onClick={() => setOffboardLog(null)} className="text-amber-700 dark:text-amber-300 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {offboardLog.map((s, i) => <p key={i} className="text-amber-800 dark:text-amber-300">✓ {s}</p>)}
        </section>
      )}

      {tab === 'members' && (
        <div className="space-y-6">
          {/* Bulk Daily Target Assignment */}
          <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Assign Daily Targets
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Push a daily quota to all active users at once, or check specific members below.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="w-28">
                  <NumericInput
                    label="Calls / day"
                    value={bulkCalls}
                    onChange={setBulkCalls}
                    min={1}
                    max={500}
                    integer
                    onValidityChange={(v) => setBulkValid((p) => ({ ...p, calls: v }))}
                  />
                </div>
                <div className="w-28">
                  <NumericInput
                    label="Meetings / day"
                    value={bulkMeetings}
                    onChange={setBulkMeetings}
                    min={0}
                    max={200}
                    integer
                    onValidityChange={(v) => setBulkValid((p) => ({ ...p, meetings: v }))}
                  />
                </div>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => handleBulkTarget(true)}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 h-[38px]"
                >
                  Apply to All ({activeUsers.length})
                </button>
                {selectedUserIds.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkTarget(false)}
                    className="rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 px-3.5 py-2 text-xs font-medium cursor-pointer disabled:opacity-60 h-[38px]"
                  >
                    Apply to Selected ({selectedUserIds.length})
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Members Directory Table */}
          <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                Company Members ({data.users.length})
              </h2>
              <span className="text-xs text-neutral-500">
                Full name, timezone & personal reminders remain user-owned and private
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] uppercase tracking-wide text-neutral-500">
                    <th className="pl-5 pr-2 py-3 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all active members"
                        checked={activeUsers.length > 0 && activeUsers.every((u) => selectedUserIds.includes(u.id))}
                        onChange={(e) =>
                          setSelectedUserIds(e.target.checked ? activeUsers.map((u) => u.id) : [])
                        }
                        className="rounded border-neutral-300 dark:border-neutral-600 accent-emerald-600"
                      />
                    </th>
                    <th className="px-3 py-3">Member</th>
                    <th className="px-3 py-3">Role / Status</th>
                    <th className="px-3 py-3">Today vs Target</th>
                    <th className="px-3 py-3 text-right">Calls / Recs</th>
                    <th className="px-3 py-3 text-right">Lines</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {data.users.map((u) => {
                    const st = userStats.get(u.id) || { todayCalls: 0, totalCalls: 0, recordings: 0, assignedLines: 0 };
                    const target = u.dailyTarget ?? 30;
                    const mtgTarget = u.dailyMeetingTarget ?? 3;
                    const pct = Math.min(100, Math.round((st.todayCalls / Math.max(1, target)) * 100));
                    const isSelf = u.id === data.user.id;
                    return (
                      <tr key={u.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                        <td className="pl-5 pr-2 py-3.5">
                          {u.status === 'ACTIVE' && (
                            <input
                              type="checkbox"
                              checked={selectedUserIds.includes(u.id)}
                              onChange={() => toggleSelectUser(u.id)}
                              className="rounded border-neutral-300 dark:border-neutral-600 accent-emerald-600"
                            />
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex items-center gap-3">
                            <UserAvatar name={u.name} size="sm" tone={u.role === 'ADMIN' ? 'emerald' : 'slate'} />
                            <div className="min-w-0">
                              <p className="font-medium text-neutral-900 dark:text-white truncate">
                                {u.name} {isSelf && <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">(You)</span>}
                              </p>
                              <p className="text-[11px] text-neutral-500 truncate">
                                {u.email || '—'} · {u.jobTitle || 'Team member'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <p className="font-medium text-neutral-800 dark:text-neutral-200">{u.role}</p>
                          <p className={`text-[11px] ${u.status === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {u.status}
                          </p>
                        </td>
                        <td className="px-3 py-3.5 min-w-[165px]">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="text-neutral-800 dark:text-neutral-200">{st.todayCalls} / {target} calls</span>
                            <span className="text-neutral-400">{mtgTarget} mtg</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                          {st.totalCalls} <span className="text-neutral-400">/ {st.recordings}</span>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                          {st.assignedLines}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetLink(u.id)}
                              title="Generate one-time password reset link"
                              className="rounded-md border border-neutral-200 dark:border-neutral-700 px-2 py-1.5 text-[11px] text-neutral-600 dark:text-neutral-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              Reset
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingUser(u);
                                  setReassignTo(data.user.id);
                                }}
                                title="Remove user safely"
                                className="rounded-md border border-rose-200 dark:border-rose-900/70 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'invites' && (
        <div className="space-y-6">
          <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Invite Team Member</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Email mode: {data.email.configured ? 'Resend API configured' : 'Manual Link Mode (copy one-time 1h link safely)'}
              </p>
            </div>
            <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input required type="text" placeholder="Full name" value={inviteName} onChange={(e) => setInviteName(e.target.value)} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
              <input required type="email" placeholder="rep@company.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'USER' | 'ADMIN')} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
                <option value="USER">Normal User (Sales Rep)</option>
                <option value="ADMIN">Admin</option>
              </select>
              <button type="submit" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">
                Create 1h invite
              </button>
            </form>
          </section>

          <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                Pending & Past Invitations ({data.invitations.length})
              </h2>
            </div>
            {data.invitations.length === 0 ? (
              <p className="p-6 text-xs text-neutral-500">No invitations sent yet.</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-xs">
                {data.invitations.map((inv) => (
                  <div key={inv.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-neutral-900 dark:text-white">{inv.name} · {inv.email}</p>
                      <p className="text-neutral-500">{inv.role} · Mode: {inv.deliveryMode}</p>
                    </div>
                    <span className="capitalize font-medium text-neutral-600 dark:text-neutral-300">{inv.deliveryStatus}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'audit' && (
        <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Immutable Audit Log ({data.auditLogs.length})</h2>
          </div>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-neutral-50 dark:bg-[#080808]">
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-left text-[11px] uppercase tracking-wide text-neutral-500">
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Resource</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {data.auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-2.5 font-mono tabular-nums text-neutral-500 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-neutral-700 dark:text-neutral-300">
                      {a.actorName} ({a.actorRole})
                    </td>
                    <td className="px-4 py-2.5 font-mono text-neutral-900 dark:text-neutral-100">{a.action}</td>
                    <td className="px-4 py-2.5 text-neutral-500">
                      {a.resourceType}{a.resourceId ? ` · ${a.resourceId}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Edit User Modal — Full Name & Timezone are READ-ONLY for Admin */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setEditingUser(null)}
        >
          <form
            onSubmit={handleSaveUser}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <UserAvatar name={editingUser.name} size="sm" tone={editingUser.role === 'ADMIN' ? 'emerald' : 'slate'} />
                <div>
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-white">Edit Member</h2>
                  <p className="text-xs text-neutral-500">{editingUser.email}</p>
                </div>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {/* Read-only user-owned identity fields */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                  Only the user can edit their own full name and timezone
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <p className="text-[11px] text-neutral-500">Full name (read-only)</p>
                    <p className="mt-0.5 text-sm font-medium text-neutral-900 dark:text-neutral-100">{editingUser.name}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-500">Timezone (read-only)</p>
                    <p className="mt-0.5 text-sm font-mono text-neutral-900 dark:text-neutral-100">{editingUser.timezone}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-neutral-500 mb-1">Job title</label>
                  <input type="text" value={editForm.jobTitle} onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-neutral-500 mb-1">Role</label>
                  <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as 'ADMIN' | 'USER' })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
                    <option value="USER">Sales Rep (USER)</option>
                    <option value="ADMIN">Admin (ADMIN)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-neutral-500 mb-1">Account Status</label>
                  <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'ACTIVE' | 'DEACTIVATED' })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="DEACTIVATED">DEACTIVATED</option>
                  </select>
                </div>
                <NumericInput
                  label="Daily call target"
                  value={editForm.dailyTarget}
                  onChange={(v) => setEditForm((p) => ({ ...p, dailyTarget: v }))}
                  min={1}
                  max={500}
                  integer
                  onValidityChange={(v) => setEditValid((p) => ({ ...p, calls: v }))}
                />
                <NumericInput
                  label="Daily meeting target"
                  value={editForm.dailyMeetingTarget}
                  onChange={(v) => setEditForm((p) => ({ ...p, dailyMeetingTarget: v }))}
                  min={0}
                  max={200}
                  integer
                  onValidityChange={(v) => setEditValid((p) => ({ ...p, meetings: v }))}
                />
              </div>
              <div>
                <label className="block text-neutral-500 mb-2">Explicit Caller ID Assignments (in addition to shared pool)</label>
                <div className="space-y-1.5 max-h-36 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5 bg-neutral-50 dark:bg-[#080808]">
                  {data.callerIds.map((cid) => {
                    const checked = editForm.assignedCallerIdIds.includes(cid.id);
                    return (
                      <label key={cid.id} className="flex items-center justify-between gap-2 py-1 px-1.5 rounded hover:bg-white dark:hover:bg-neutral-900 cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditForm((prev) => ({
                                ...prev,
                                assignedCallerIdIds: checked
                                  ? prev.assignedCallerIdIds.filter((id) => id !== cid.id)
                                  : [...prev.assignedCallerIdIds, cid.id],
                              }))
                            }
                            className="accent-emerald-600"
                          />
                          <span className="font-mono text-neutral-800 dark:text-neutral-200">{cid.phoneE164}</span>
                          <span className="text-neutral-500">{cid.label}</span>
                        </span>
                        <span className="text-[10px] text-neutral-400 capitalize">{cid.isSharedPool ? 'Shared' : cid.providerId}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-xs text-neutral-500 cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingUser} className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-60">
                {savingUser ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Soft-Delete User Modal */}
      {deletingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setDeletingUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                  Delete {deletingUser.name}?
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  This runs the offboarding flow, immediately revokes all active sessions, preserves all historical call snapshots for Admin audit, and marks the account as deleted.
                </p>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Reassign their contacts & open follow-ups to
              </label>
              <select
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-xs"
              >
                <option value="">Leave unassigned (shared pool)</option>
                {data.users
                  .filter((u) => u.id !== deletingUser.id && u.status === 'ACTIVE')
                  .map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeletingUser(null)} className="px-4 py-2 text-xs text-neutral-500 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleDeleteUser}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {deletingBusy ? 'Removing…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- PERSONAL PROFILE (ONLY the user edits their own name & timezone), PASSWORD, TARGET, APPEARANCE, MFA ---
export const SettingsView: React.FC<{ data: BootstrapPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const { updateProfile, changePassword, setupMfa, verifyMfa } = useUser();
  const [name, setName] = useState(data.user.name);
  const [jobTitle, setJobTitle] = useState(data.user.jobTitle || '');
  const [timezone, setTimezone] = useState(data.user.timezone || 'America/New_York');
  const [defaultCallerIdId, setDefaultCallerIdId] = useState(data.user.defaultCallerIdId || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(data.user.notificationsEnabled ?? true);
  const [dailyTarget, setDailyTarget] = useState<number>(data.user.dailyTarget || 30);
  const [targetValid, setTargetValid] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const [theme, setTheme] = useState<ThemePreference>(data.user.themePreference || 'system');
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; recoveryCodes: string[] } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');

  const maxDailyTarget = data.user.role === 'ADMIN' ? 500 : data.workspace.settings.personalTargetMaxPerDay;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetValid) {
      toast.error('Please enter a valid daily call target.');
      return;
    }
    setProfileSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        jobTitle: jobTitle.trim(),
        timezone,
        defaultCallerIdId: defaultCallerIdId || null,
        notificationsEnabled,
        dailyTarget,
      });
      toast.success('Personal profile and preferences saved.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    setPwdSaving(true);
    try {
      const res = await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      toast.success(res.message || 'Password updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleThemeChange = async (pref: ThemePreference) => {
    setTheme(pref);
    applyThemePreference(pref);
    try {
      await updateProfile({ themePreference: pref });
      toast.success(`Theme set to ${pref}.`);
    } catch {
      // still applied locally
    }
  };

  const handleStartMfa = async () => {
    try {
      const res = await setupMfa();
      setMfaSetup({ secret: res.secret, recoveryCodes: res.recoveryCodes });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'MFA setup failed.');
    }
  };

  const handleVerifyMfa = async () => {
    try {
      await verifyMfa(mfaVerifyCode);
      toast.success('TOTP MFA enabled on your account.');
      setMfaSetup(null);
      setMfaVerifyCode('');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid authenticator code.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">Account & Settings</h1>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          {data.user.email} · {data.user.role} · Only you can edit your own full name and timezone
        </p>
      </div>

      {/* Personal Profile */}
      <form onSubmit={handleSaveProfile} className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <UserAvatar name={name || data.user.name} size="lg" tone={data.user.role === 'ADMIN' ? 'emerald' : 'slate'} />
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-1.5">
              <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Personal Profile
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Your full name & timezone are strictly self-managed (Admins cannot change them).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-neutral-500 mb-1">Full name</label>
            <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">Job title</label>
            <input type="text" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">Timezone</label>
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
              {COMMON_TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">Default Caller ID</label>
            <select value={defaultCallerIdId} onChange={(e) => setDefaultCallerIdId(e.target.value)} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono">
              <option value="">First available line</option>
              {data.callerIds.map((c) => (
                <option key={c.id} value={c.id}>{c.phoneE164} — {c.label}</option>
              ))}
            </select>
          </div>
          <NumericInput
            label={data.user.role === 'ADMIN' ? 'Personal Daily Call Target' : `Personal Daily Call Target (max ${maxDailyTarget})`}
            value={dailyTarget}
            onChange={setDailyTarget}
            min={1}
            max={maxDailyTarget}
            integer
            onValidityChange={setTargetValid}
          />
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
                className="accent-emerald-600"
              />
              Enable in-app call & reminder alerts
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={profileSaving}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
          >
            {profileSaving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-neutral-500" /> Change Password
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Changing your password immediately signs out all other active devices and sessions.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-neutral-500 mb-1">Current password</label>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">New password (min 8 chars)</label>
            <input
              required
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={pwdSaving}
            className="rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 cursor-pointer disabled:opacity-60"
          >
            {pwdSaving ? 'Updating…' : 'Update password'}
          </button>
        </div>
      </form>

      {/* Theme */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-6 space-y-3">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Appearance</h2>
        <div className="inline-flex p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 gap-1">
          {(['system', 'light', 'dark'] as ThemePreference[]).map((pref) => (
            <button
              key={pref}
              type="button"
              onClick={() => handleThemeChange(pref)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                theme === pref
                  ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {pref}
            </button>
          ))}
        </div>
      </section>

      {/* TOTP MFA */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-neutral-500" />
            Two-Factor Authentication (TOTP MFA)
          </h2>
          <span className={`text-xs font-medium ${data.user.mfaEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500'}`}>
            {data.user.mfaEnabled ? 'Enabled' : 'Not enabled'}
          </span>
        </div>
        {!data.user.mfaEnabled && !mfaSetup && (
          <button type="button" onClick={handleStartMfa} className="rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3.5 py-2 text-xs font-medium cursor-pointer">
            Set up authenticator app
          </button>
        )}
        {mfaSetup && (
          <div className="space-y-3 pt-2">
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Add this base32 secret to your authenticator app: <span className="font-mono font-semibold text-neutral-900 dark:text-white">{mfaSetup.secret}</span>
            </p>
            <div className="rounded-lg bg-neutral-50 dark:bg-[#080808] border border-neutral-200 dark:border-neutral-800 p-3 text-xs font-mono">
              Single-use recovery codes: {mfaSetup.recoveryCodes.join(' · ')}
            </div>
            <div className="flex gap-2">
              <input value={mfaVerifyCode} onChange={(e) => setMfaVerifyCode(e.target.value)} placeholder="6-digit code" className="w-36 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono tabular-nums" />
              <button type="button" onClick={handleVerifyMfa} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">
                <Check className="w-3.5 h-3.5" /> Verify & Enable
              </button>
            </div>
          </div>
        )}
      </section>

      {/* PWA Install */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-neutral-500" />
            Install Desktop / Mobile App (PWA)
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            PWA updates notify gently and never force-reload during an active call.
          </p>
        </div>
        <PWAInstallButton />
      </section>
    </div>
  );
};
