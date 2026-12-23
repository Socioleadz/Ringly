import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  Play,
  CheckCircle2,
  Clock,
  Search,
  Volume2,
  CalendarClock,
  TrendingUp,
  PhoneCall,
  Users,
  DollarSign,
  RotateCcw,
  Plus,
  Edit3,
  Trash2,
  X,
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCalls } from '../hooks/useCalls';
import { useFollowUps } from '../hooks/useFollowUps';
import { formatDuration, OUTCOME_LABELS } from '../lib/dtmf';
import { BootstrapPayload, CallRecord, FollowUp } from '../lib/types';
import { AudioPlayerModal, RecordingGrant, UserAvatar } from './AudioPlayerModal';
import { DateTimePicker, formatZonedDisplay } from './DateTimePicker';

// Emerald / Teal / Amber / Monochrome neutral chart palette (no indigo/blue)
const CHART_COLORS = ['#10b981', '#059669', '#d97706', '#14b8a6', '#737373', '#a3a3a3', '#34d399'];

const ChartTooltipCard: React.FC<{
  active?: boolean;
  label?: string | number;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string }>;
  formatter?: (val: number, name: string) => string;
}> = ({ active, payload, label, formatter }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-xl px-3.5 py-2.5 text-xs">
      {label !== undefined && (
        <p className="font-semibold text-neutral-900 dark:text-white mb-1.5 pb-1 border-b border-neutral-100 dark:border-neutral-800">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const name = String(entry.name || entry.dataKey || '');
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || '#10b981' }}
                />
                {name}
              </span>
              <span className="font-mono tabular-nums font-medium text-neutral-900 dark:text-white">
                {formatter ? formatter(val, name) : val}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- CALL HISTORY & AUTHORIZED PLAYABLE RECORDINGS (with immutable snapshots) ---
export const HistoryView: React.FC<{ data: BootstrapPayload }> = ({ data }) => {
  const { requestRecordingAccess } = useCalls();
  const isAdmin = data.user.role === 'ADMIN';
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('');
  const [recordingOnly, setRecordingOnly] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [playbackGrant, setPlaybackGrant] = useState<RecordingGrant | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.calls.filter((c) => {
      if (providerFilter && c.providerId !== providerFilter) return false;
      if (userFilter && c.userId !== userFilter) return false;
      if (outcomeFilter && c.outcome !== outcomeFilter) return false;
      const hasRec = Boolean(
        c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
      );
      if (recordingOnly && !hasRec) return false;
      if (q) {
        return (
          (c.contactNameSnapshot || c.contactName).toLowerCase().includes(q) ||
          (c.companyNameSnapshot || c.companyName).toLowerCase().includes(q) ||
          (c.categoryNameSnapshot || '').toLowerCase().includes(q) ||
          c.destinationE164.includes(q) ||
          c.callerIdE164.includes(q) ||
          (c.userNameSnapshot || c.userName).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.calls, search, providerFilter, userFilter, outcomeFilter, recordingOnly]);

  const playableCount = useMemo(
    () =>
      data.calls.filter(
        (c) => c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
      ).length,
    [data.calls]
  );

  const handleOpenRecording = async (call: CallRecord) => {
    setOpeningId(call.id);
    try {
      const res = await requestRecordingAccess(call.id);
      setPlaybackGrant({
        call,
        token: res.signedPlaybackToken,
        streamUrl: res.streamUrl,
        downloadUrl: res.downloadUrl,
        hasRealAudio: res.hasRealAudio,
        segments: res.segments,
        events: res.events,
        note: res.note,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Recording access denied.');
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {isAdmin
              ? `Company-wide immutable history · ${data.calls.length} calls · ${playableCount} playable recordings`
              : `Private call log · ${data.calls.length} of your calls · ${playableCount} recordings you can play`}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Call History & Recordings
          </h1>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contact, category, phone, or rep…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
          >
            <option value="">All providers</option>
            {['signalwire', 'twilio', 'telnyx', 'plivo', 'vonage'].map((p) => (
              <option key={p} value={p} className="capitalize">
                {p}
              </option>
            ))}
          </select>
          {isAdmin && (
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="">All team members</option>
              {data.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
          >
            <option value="">All outcomes</option>
            {Object.entries(OUTCOME_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setRecordingOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              recordingOnly
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" /> With recording
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <th className="px-5 py-3">Date & Direction</th>
                <th className="px-4 py-3">Contact & Snapshot</th>
                {isAdmin && <th className="px-4 py-3">Rep (Snapshot)</th>}
                <th className="px-4 py-3">Line / Provider</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3 text-right">Duration / Cost</th>
                <th className="px-5 py-3 text-right">Recording</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="px-5 py-14 text-center">
                    <PhoneCall className="w-6 h-6 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">No calls match your filters</p>
                    <p className="text-xs text-neutral-500 mt-1">Adjust search terms or clear filters to see available history.</p>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const segCount = c.recording?.segments?.length || 0;
                  const hasRecording = Boolean(
                    c.recording && (c.recording.status === 'completed' || segCount > 0)
                  );
                  const displayContact = c.contactNameSnapshot || c.contactName;
                  const displayCompany = c.companyNameSnapshot || c.companyName;
                  const displayUser = c.userNameSnapshot || c.userName;
                  const displayCategory = c.categoryNameSnapshot;
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                    >
                      <td className="px-5 py-3.5 text-xs whitespace-nowrap">
                        <p className="font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                          {new Date(c.startedAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                        <p className="text-neutral-500 dark:text-neutral-400 capitalize mt-0.5">
                          {c.direction} · {c.status}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{displayContact}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {displayCompany ? `${displayCompany} · ` : ''}
                          <span className="font-mono tabular-nums">{c.destinationE164}</span>
                        </p>
                        {displayCategory && (
                          <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                            {displayCategory}
                          </p>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <UserAvatar name={displayUser} size="sm" tone="slate" />
                            <span className="text-xs text-neutral-700 dark:text-neutral-300">{displayUser}</span>
                          </div>
                        </td>
                      )}
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <p className="font-mono tabular-nums text-neutral-800 dark:text-neutral-200">{c.callerIdE164}</p>
                        <p className="text-neutral-500 dark:text-neutral-400 capitalize mt-0.5">{c.providerId}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            c.outcome === 'meeting_booked'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : c.outcome === 'asked_not_to_call' || c.outcome === 'wrong_number'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {c.outcome ? OUTCOME_LABELS[c.outcome] || c.outcome : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        <p className="text-neutral-900 dark:text-neutral-100">{formatDuration(c.durationSeconds)}</p>
                        <p className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                          ${(c.actualCostUsd ?? 0).toFixed(4)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {hasRecording ? (
                          <div className="inline-flex items-center gap-2">
                            {segCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                <Layers className="w-3 h-3" /> {segCount}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={openingId === c.id}
                              onClick={() => handleOpenRecording(c)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              {openingId === c.id ? 'Opening…' : 'Play'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400 dark:text-neutral-500 capitalize">
                            {c.recording?.status ?? 'None'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {playbackGrant && (
        <AudioPlayerModal grant={playbackGrant} onClose={() => setPlaybackGrant(null)} />
      )}
    </div>
  );
};

// --- FOLLOW-UPS QUEUE (Full CRUD + Custom Calendar Rescheduling) ---
type FollowUpTab = 'upcoming' | 'overdue' | 'pending' | 'completed' | 'all';

export const FollowUpsView: React.FC<{
  data: BootstrapPayload;
  onRefresh: () => void;
}> = ({ data, onRefresh }) => {
  const { createFollowUp, updateFollowUp, deleteFollowUp } = useFollowUps();
  const isAdmin = data.user.role === 'ADMIN';
  const userTz = data.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [tab, setTab] = useState<FollowUpTab>('pending');
  const [userFilter, setUserFilter] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUp | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContactId, setFormContactId] = useState('');
  const [formDueAt, setFormDueAt] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Reschedule modal state (allows ANY custom date!)
  const [rescheduling, setRescheduling] = useState<FollowUp | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleBusy, setRescheduleBusy] = useState(false);

  const now = Date.now();

  const scoped = useMemo(() => {
    return data.followUps
      .filter((f) => {
        if (userFilter && f.userId !== userFilter) return false;
        const dueMs = new Date(f.dueAt).getTime();
        if (tab === 'upcoming') return f.status === 'pending' && dueMs >= now;
        if (tab === 'overdue') return f.status === 'pending' && dueMs < now;
        if (tab === 'pending') return f.status === 'pending';
        if (tab === 'completed') return f.status === 'completed';
        return true;
      })
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  }, [data.followUps, tab, userFilter, now]);

  const pendingCount = data.followUps.filter((f) => f.status === 'pending').length;
  const overdueCount = data.followUps.filter(
    (f) => f.status === 'pending' && new Date(f.dueAt).getTime() < now
  ).length;
  const upcomingCount = data.followUps.filter(
    (f) => f.status === 'pending' && new Date(f.dueAt).getTime() >= now
  ).length;
  const completedCount = data.followUps.filter((f) => f.status === 'completed').length;

  const openCreateModal = () => {
    setEditing(null);
    setFormTitle('');
    setFormContactId('');
    const d = new Date(Date.now() + 86400_000);
    d.setMinutes(0, 0, 0);
    setFormDueAt(d.toISOString());
    setFormNotes('');
    setModalOpen(true);
  };

  const openEditModal = (fu: FollowUp) => {
    setEditing(fu);
    setFormTitle(fu.title);
    setFormContactId(fu.contactId || '');
    setFormDueAt(fu.dueAt);
    setFormNotes(fu.notes || '');
    setModalOpen(true);
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      toast.error('Please enter a follow-up title.');
      return;
    }
    if (!formDueAt) {
      toast.error('Please pick a follow-up date and time.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateFollowUp(editing.id, {
          title: formTitle.trim(),
          contactId: formContactId || null,
          dueAt: formDueAt,
          timezone: userTz,
          notes: formNotes.trim(),
        });
        toast.success('Follow-up updated.');
      } else {
        await createFollowUp({
          title: formTitle.trim(),
          contactId: formContactId || null,
          dueAt: formDueAt,
          timezone: userTz,
          notes: formNotes.trim(),
        });
        toast.success('Follow-up scheduled.');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save follow-up.');
    } finally {
      setSaving(false);
    }
  };

  const handleRescheduleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduling || !rescheduleDate) {
      toast.error('Please select a new date and time.');
      return;
    }
    setRescheduleBusy(true);
    try {
      await updateFollowUp(rescheduling.id, {
        status: 'pending',
        dueAt: rescheduleDate,
        timezone: userTz,
      });
      toast.success(`Rescheduled to ${formatZonedDisplay(rescheduleDate, userTz)}.`);
      setRescheduling(null);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reschedule failed.');
    } finally {
      setRescheduleBusy(false);
    }
  };

  const updateStatus = async (id: string, status: 'pending' | 'completed') => {
    try {
      await updateFollowUp(id, { status });
      toast.success(status === 'completed' ? 'Follow-up marked complete.' : 'Follow-up reopened.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteFollowUp(id);
      toast.info('Follow-up deleted.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {isAdmin ? 'Company-wide follow-up schedule (Admin)' : 'Your personal follow-up schedule'} · Timezone: {userTz}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Follow-ups
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs text-neutral-700 dark:text-neutral-200"
            >
              <option value="">All team members</option>
              {data.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Follow-Up
          </button>
        </div>
      </div>

      {/* Summary line */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] divide-x divide-y sm:divide-y-0 divide-neutral-200 dark:divide-neutral-800 overflow-hidden">
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Pending</p>
          <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">{pendingCount}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Upcoming</p>
          <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">{upcomingCount}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Overdue</p>
          <p className={`mt-1 text-2xl font-mono tabular-nums font-semibold ${overdueCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-900 dark:text-white'}`}>
            {overdueCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Completed</p>
          <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-neutral-600 dark:text-neutral-300">{completedCount}</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 gap-0.5">
        {([
          ['pending', `Pending (${pendingCount})`],
          ['upcoming', `Upcoming (${upcomingCount})`],
          ['overdue', `Overdue (${overdueCount})`],
          ['completed', `Completed (${completedCount})`],
          ['all', 'All'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              tab === key
                ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* List */}
      <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] divide-y divide-neutral-100 dark:divide-neutral-800/80">
        {scoped.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              {tab === 'overdue' ? 'No overdue follow-ups.' : 'No follow-ups in this view.'}
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Schedule a follow-up
            </button>
          </div>
        ) : (
          scoped.map((fu) => {
            const overdue = fu.status === 'pending' && new Date(fu.dueAt).getTime() < now;
            const owner = data.users.find((u) => u.id === fu.userId);
            return (
              <div
                key={fu.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={`text-sm font-medium ${
                        fu.status === 'completed'
                          ? 'text-neutral-400 dark:text-neutral-500 line-through'
                          : 'text-neutral-900 dark:text-white'
                      }`}
                    >
                      {fu.title}
                    </p>
                    {overdue && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        · Overdue
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                    {fu.contactName}
                    {fu.companyName ? ` (${fu.companyName})` : ''}
                    {fu.phoneE164 ? (
                      <>
                        {' · '}
                        <span className="font-mono tabular-nums">{fu.phoneE164}</span>
                      </>
                    ) : null}
                    {isAdmin && (owner || fu.ownerNameSnapshot)
                      ? ` · Owner: ${fu.ownerNameSnapshot || owner?.name}`
                      : ''}
                  </p>
                  {fu.notes && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                      {fu.notes}
                    </p>
                  )}
                  <p className={`text-xs mt-1.5 inline-flex items-center gap-1.5 ${overdue ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
                    <Clock className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">
                      {formatZonedDisplay(fu.dueAt, fu.timezone || userTz)}
                    </span>
                    <span>({fu.timezone || userTz})</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(fu)}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  {fu.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduling(fu);
                          setRescheduleDate(fu.dueAt);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        <CalendarClock className="w-3.5 h-3.5" /> Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStatus(fu.id, 'completed')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateStatus(fu.id, 'pending')}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reopen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(fu.id)}
                    title="Delete follow-up"
                    aria-label="Delete follow-up"
                    className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-400 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-900 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Add / Edit Follow-Up Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveFollowUp}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                {editing ? 'Edit Follow-Up' : 'Add Follow-Up'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">Title</label>
                <input
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Call back about proposal pricing"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">Contact (optional)</label>
                <select
                  value={formContactId}
                  onChange={(e) => setFormContactId(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">No specific contact</option>
                  {data.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.phoneE164}
                    </option>
                  ))}
                </select>
              </div>

              <DateTimePicker
                label="Follow-up date & time"
                value={formDueAt}
                onChange={setFormDueAt}
                timezone={userTz}
                includeTime
              />

              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Key context, questions to ask, next step…"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Schedule Follow-Up'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Date Reschedule Modal (any date via calendar picker!) */}
      {rescheduling && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setRescheduling(null)}
        >
          <form
            onSubmit={handleRescheduleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-white">Reschedule Follow-Up</h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">{rescheduling.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduling(null)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <DateTimePicker
              label="Select any new date & time"
              value={rescheduleDate}
              onChange={setRescheduleDate}
              timezone={userTz}
              includeTime
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRescheduling(null)}
                className="px-4 py-2 text-xs font-medium text-neutral-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rescheduleBusy}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {rescheduleBusy ? 'Saving…' : 'Save New Date'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- ANALYTICS (Emerald / Teal / Amber / True-Black Charts + Admin Leaderboard) ---
export const AnalyticsView: React.FC<{ data: BootstrapPayload }> = ({ data }) => {
  const isAdmin = data.user.role === 'ADMIN';
  const [rangeDays, setRangeDays] = useState<'7' | '14' | '30' | 'all'>('14');
  const [selectedUserId, setSelectedUserId] = useState<string>('');

  const scopedCalls = useMemo(() => {
    const cutoff = rangeDays === 'all' ? 0 : Date.now() - Number(rangeDays) * 86400_000;
    return data.calls.filter((c) => {
      if (new Date(c.startedAt).getTime() < cutoff) return false;
      if (isAdmin && selectedUserId && c.userId !== selectedUserId) return false;
      return true;
    });
  }, [data.calls, rangeDays, isAdmin, selectedUserId]);

  const dailyTarget = useMemo(() => {
    if (!isAdmin) return data.user.dailyTarget ?? 30;
    if (selectedUserId) {
      const targetUser = data.users.find((u) => u.id === selectedUserId);
      return targetUser?.dailyTarget ?? 30;
    }
    const active = data.users.filter((u) => u.status === 'ACTIVE');
    return active.reduce((acc, u) => acc + (u.dailyTarget ?? 30), 0) || 30;
  }, [isAdmin, selectedUserId, data.users, data.user.dailyTarget]);

  const byDay = useMemo(() => {
    const map = new Map<string, { iso: string; day: string; calls: number; connected: number; meetings: number }>();
    const daysCount = rangeDays === 'all' ? 14 : Math.min(30, Number(rangeDays));
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      map.set(iso, { iso, day: label, calls: 0, connected: 0, meetings: 0 });
    }
    for (const c of scopedCalls) {
      const iso = new Date(c.startedAt).toISOString().slice(0, 10);
      const cur = map.get(iso) || {
        iso,
        day: new Date(c.startedAt).toLocaleDateString([], { month: 'short', day: 'numeric' }),
        calls: 0,
        connected: 0,
        meetings: 0,
      };
      cur.calls += 1;
      if (c.durationSeconds > 0) cur.connected += 1;
      if (c.outcome === 'meeting_booked') cur.meetings += 1;
      map.set(iso, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.iso.localeCompare(b.iso));
  }, [scopedCalls, rangeDays]);

  const byHour = useMemo(() => {
    const buckets = Array.from({ length: 10 }, (_, idx) => {
      const hr = 8 + idx;
      return { hour: `${hr > 12 ? hr - 12 : hr}${hr >= 12 ? 'p' : 'a'}`, calls: 0, connected: 0 };
    });
    for (const c of scopedCalls) {
      const h = new Date(c.startedAt).getHours();
      const idx = Math.max(0, Math.min(9, h - 8));
      buckets[idx].calls += 1;
      if (c.durationSeconds > 0) buckets[idx].connected += 1;
    }
    return buckets;
  }, [scopedCalls]);

  const byProvider = useMemo(() => {
    const map = new Map<
      string,
      { provider: string; calls: number; answered: number; duration: number; cost: number }
    >();
    for (const c of scopedCalls) {
      const cur = map.get(c.providerId) || {
        provider: c.providerId,
        calls: 0,
        answered: 0,
        duration: 0,
        cost: 0,
      };
      cur.calls += 1;
      if (c.durationSeconds > 0) cur.answered += 1;
      cur.duration += c.durationSeconds;
      cur.cost += c.actualCostUsd ?? 0;
      map.set(c.providerId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.calls - a.calls);
  }, [scopedCalls]);

  const byOutcome = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of scopedCalls) {
      const label = c.outcome ? OUTCOME_LABELS[c.outcome] || c.outcome : c.status;
      map.set(label, (map.get(label) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [scopedCalls]);

  const leaderboard = useMemo(() => {
    if (!isAdmin) return [];
    const todayIso = new Date().toISOString().slice(0, 10);
    return data.users
      .filter((u) => u.status === 'ACTIVE')
      .map((u) => {
        const allUserCalls = data.calls.filter((c) => c.userId === u.id);
        const periodCalls = scopedCalls.filter((c) => c.userId === u.id);
        const todayCalls = allUserCalls.filter(
          (c) => new Date(c.startedAt).toISOString().slice(0, 10) === todayIso
        ).length;
        const connected = periodCalls.filter((c) => c.durationSeconds > 0).length;
        const meetings = periodCalls.filter((c) => c.outcome === 'meeting_booked').length;
        const talkSec = periodCalls.reduce((acc, c) => acc + c.durationSeconds, 0);
        const recordings = periodCalls.filter(
          (c) => c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
        ).length;
        const target = u.dailyTarget ?? 30;
        return {
          user: u,
          todayCalls,
          target,
          calls: periodCalls.length,
          connectRate: periodCalls.length > 0 ? Math.round((connected / periodCalls.length) * 100) : 0,
          meetings,
          talkSec,
          recordings,
        };
      })
      .sort((a, b) => b.calls - a.calls);
  }, [isAdmin, data.users, data.calls, scopedCalls]);

  const totalCalls = scopedCalls.length;
  const totalAnswered = scopedCalls.filter((c) => c.durationSeconds > 0).length;
  const totalMeetings = scopedCalls.filter((c) => c.outcome === 'meeting_booked').length;
  const totalDur = scopedCalls.reduce((acc, c) => acc + c.durationSeconds, 0);
  const totalSpend = scopedCalls.reduce((acc, c) => acc + (c.actualCostUsd ?? 0), 0);
  const totalRecordings = scopedCalls.filter(
    (c) => c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
  ).length;
  const connectRate = totalCalls > 0 ? Math.round((totalAnswered / totalCalls) * 100) : 0;
  const avgDuration = totalAnswered > 0 ? Math.round(totalDur / totalAnswered) : 0;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {isAdmin
              ? selectedUserId
                ? `Filtered to ${data.users.find((u) => u.id === selectedUserId)?.name || 'Rep'}`
                : 'Company-wide performance, connect windows & carrier metrics'
              : 'Strictly private analytics based solely on your own call activity'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Analytics
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="">All Team ({data.users.filter((u) => u.status === 'ACTIVE').length})</option>
              {data.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role === 'ADMIN' ? 'Admin' : 'Rep'})
                </option>
              ))}
            </select>
          )}
          <div className="inline-flex p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 gap-0.5">
            {([
              ['7', '7D'],
              ['14', '14D'],
              ['30', '30D'],
              ['all', 'All'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setRangeDays(val)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  rangeDays === val
                    ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] divide-x divide-y md:divide-y-0 divide-neutral-200 dark:divide-neutral-800 overflow-hidden">
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5 text-emerald-500" /> Calls
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">{totalCalls}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> Connect Rate
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">{connectRate}%</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-teal-500" /> Avg Talk
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">{formatDuration(avgDuration)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-500" /> Meetings
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">{totalMeetings}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-neutral-500" /> Recordings
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">{totalRecordings}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-neutral-500" /> Spend
          </p>
          <p className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">${totalSpend.toFixed(2)}</p>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Call volume & meetings trend</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Total dials, connected conversations, and booked meetings vs daily goal ({dailyTarget})
              </p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={byDay} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="gradConn" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#525252" strokeOpacity={0.22} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltipCard />} />
                {dailyTarget <= Math.max(10, ...byDay.map((d) => d.calls)) + 4 && (
                  <ReferenceLine
                    y={dailyTarget}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    label={{ value: `Goal ${dailyTarget}`, position: 'insideTopRight', fill: '#d97706', fontSize: 10 }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="calls"
                  name="Total Calls"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#gradTotal)"
                />
                <Area
                  type="monotone"
                  dataKey="connected"
                  name="Connected"
                  stroke="#14b8a6"
                  strokeWidth={2}
                  fill="url(#gradConn)"
                />
                <Line
                  type="monotone"
                  dataKey="meetings"
                  name="Meetings"
                  stroke="#d97706"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#d97706' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Outcome Donut */}
        <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5 flex flex-col">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Outcome distribution</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 mb-3">Share of logged dispositions</p>
          <div className="relative h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={byOutcome.length ? byOutcome : [{ name: 'No calls', value: 1 }]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={byOutcome.length > 1 ? 2 : 0}
                  stroke="none"
                >
                  {(byOutcome.length ? byOutcome : [{ name: 'No calls', value: 1 }]).map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={byOutcome.length ? CHART_COLORS[idx % CHART_COLORS.length] : '#404040'}
                    />
                  ))}
                </Pie>
                {byOutcome.length > 0 && <Tooltip content={<ChartTooltipCard />} />}
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-mono tabular-nums font-semibold text-neutral-900 dark:text-white">
                {totalCalls}
              </span>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">total calls</span>
            </div>
          </div>
          <div className="mt-3 space-y-1.5 text-xs flex-1 overflow-y-auto">
            {byOutcome.map((entry, idx) => {
              const pct = totalCalls > 0 ? Math.round((entry.value / totalCalls) * 100) : 0;
              return (
                <div key={entry.name} className="flex items-center justify-between py-1 border-b border-neutral-100 dark:border-neutral-800/80 last:border-0">
                  <span className="flex items-center gap-2 text-neutral-700 dark:text-neutral-300 truncate pr-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="truncate">{entry.name}</span>
                  </span>
                  <span className="font-mono tabular-nums text-neutral-900 dark:text-white shrink-0">
                    {entry.value} <span className="text-neutral-400">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Second Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] p-5">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Hourly connect window</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 mb-4">
            Best times of day prospects pick up (8am – 5pm local)
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byHour} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#525252" strokeOpacity={0.22} vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltipCard />} />
                <Bar dataKey="calls" name="Dials" fill="#525252" radius={[4, 4, 0, 0]} />
                <Bar dataKey="connected" name="Connected" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Provider metrics</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Answer ratio, talk duration & carrier spend</p>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] uppercase tracking-wide text-neutral-500">
                  <th className="px-5 py-2.5">Provider</th>
                  <th className="px-3 py-2.5 text-right">Calls</th>
                  <th className="px-3 py-2.5 text-right">Answer %</th>
                  <th className="px-3 py-2.5 text-right">Avg Dur</th>
                  <th className="px-5 py-2.5 text-right">Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {byProvider.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-neutral-400">
                      No carrier traffic in selected range.
                    </td>
                  </tr>
                ) : (
                  byProvider.map((p) => {
                    const rate = p.calls > 0 ? Math.round((p.answered / p.calls) * 100) : 0;
                    const avg = p.answered > 0 ? Math.round(p.duration / p.answered) : 0;
                    return (
                      <tr key={p.provider} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                        <td className="px-5 py-3 font-medium text-neutral-900 dark:text-neutral-100 capitalize">
                          {p.provider}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                          {p.calls}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {rate}%
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                          {formatDuration(avg)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-neutral-900 dark:text-white">
                          ${p.cost.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Admin-Only Team Leaderboard */}
      {isAdmin && (
        <section className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Team performance leaderboard</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Click any member to filter charts above · Daily goal attainment tracked in real time
              </p>
            </div>
            {selectedUserId && (
              <button
                type="button"
                onClick={() => setSelectedUserId('')}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Show all reps
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] uppercase tracking-wide text-neutral-500">
                  <th className="px-5 py-3">Member</th>
                  <th className="px-4 py-3">Today vs Target</th>
                  <th className="px-4 py-3 text-right">Calls ({rangeDays === 'all' ? 'All' : `${rangeDays}d`})</th>
                  <th className="px-4 py-3 text-right">Connect %</th>
                  <th className="px-4 py-3 text-right">Meetings</th>
                  <th className="px-4 py-3 text-right">Talk Time</th>
                  <th className="px-5 py-3 text-right">Recordings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {leaderboard.map((row) => {
                  const pct = Math.min(100, Math.round((row.todayCalls / Math.max(1, row.target)) * 100));
                  const activeRow = selectedUserId === row.user.id;
                  return (
                    <tr
                      key={row.user.id}
                      onClick={() => setSelectedUserId(activeRow ? '' : row.user.id)}
                      className={`cursor-pointer transition-colors ${
                        activeRow
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/35'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                      }`}
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar name={row.user.name} size="sm" tone={row.user.role === 'ADMIN' ? 'emerald' : 'slate'} />
                          <div>
                            <p className="font-medium text-neutral-900 dark:text-white">{row.user.name}</p>
                            <p className="text-[11px] text-neutral-500">{row.user.jobTitle || row.user.role}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 min-w-[160px]">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                          <span className="text-neutral-700 dark:text-neutral-300">
                            {row.todayCalls} / {row.target}
                          </span>
                          <span className="text-neutral-500">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-neutral-900 dark:text-white">
                        {row.calls}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {row.connectRate}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-900 dark:text-white">
                        {row.meetings}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                        {formatDuration(row.talkSec)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                        {row.recordings}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
