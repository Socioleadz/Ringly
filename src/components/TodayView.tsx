import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { PhoneCall, ArrowRight, CheckCircle2, Voicemail, Clock, Target, BellRing } from 'lucide-react';
import { AppRoute, BootstrapPayload, Contact } from '../lib/types';
import { formatDuration, OUTCOME_LABELS } from '../lib/dtmf';
import { UserAvatar } from './AudioPlayerModal';

interface TodayViewProps {
  data: BootstrapPayload;
  onNavigate: (route: AppRoute) => void;
  onStartCallingContact: (contact: Contact) => void;
  onCompleteFollowUp: (id: string) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  data,
  onNavigate,
  onStartCallingContact,
  onCompleteFollowUp,
}) => {
  const isAdmin = data.user.role === 'ADMIN';
  const companyName = data.company?.name || data.workspace.name || 'Ringly';
  const now = Date.now();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const visibleCalls = data.calls;
  const todaysCalls = visibleCalls.filter((c) => new Date(c.startedAt).getTime() >= startOfDay.getTime());
  const answered = visibleCalls.filter((c) => c.durationSeconds > 0).length;
  const connectRate = visibleCalls.length > 0 ? Math.round((answered / visibleCalls.length) * 100) : 0;
  const meetings = visibleCalls.filter((c) => c.outcome === 'meeting_booked').length;
  const playableRecordings = visibleCalls.filter(
    (c) => c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
  ).length;

  const targetRec = isAdmin
    ? data.targets.find((t) => t.scope === 'team' && t.period === 'daily')
    : data.targets.find((t) => t.scope === 'user' && t.userId === data.user.id && t.period === 'daily');
  const dailyGoal = targetRec?.callTarget ?? data.user.dailyTarget ?? 30;
  const progressPct = Math.min(100, Math.round((todaysCalls.length / Math.max(1, dailyGoal)) * 100));

  const pendingFollowUps = data.followUps.filter((f) => f.status === 'pending');
  const overdueFollowUps = pendingFollowUps.filter((f) => new Date(f.dueAt).getTime() < now);
  const dueSoonFollowUps = [...pendingFollowUps]
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
    .slice(0, 5);

  const pendingReminders = (data.reminders || []).filter((r) => r.status === 'pending');
  const overdueReminders = pendingReminders.filter((r) => new Date(r.dueAt).getTime() < now);

  const availableCallerIds = data.callerIds.filter((c) => c.availability === 'AVAILABLE').length;
  const busyCallerIds = data.callerIds.filter((c) => c.availability === 'BUSY').length;

  const trendData = useMemo(() => {
    const days: Array<{ label: string; key: string; calls: number; connected: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        key,
        calls: 0,
        connected: 0,
      });
    }
    const byKey = new Map(days.map((d) => [d.key, d]));
    for (const c of visibleCalls) {
      const key = new Date(c.startedAt).toISOString().slice(0, 10);
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.calls += 1;
        if (c.durationSeconds > 0) bucket.connected += 1;
      }
    }
    return days;
  }, [visibleCalls]);

  const teamProgress = useMemo(() => {
    if (!isAdmin) return [];
    return data.users
      .filter((u) => u.status === 'ACTIVE')
      .map((u) => {
        const uToday = todaysCalls.filter((c) => c.userId === u.id).length;
        const uTargetRec = data.targets.find((t) => t.scope === 'user' && t.userId === u.id && t.period === 'daily');
        const uGoal = uTargetRec?.callTarget ?? u.dailyTarget ?? 30;
        const pct = Math.min(100, Math.round((uToday / Math.max(1, uGoal)) * 100));
        return { user: u, today: uToday, goal: uGoal, pct };
      });
  }, [data.targets, data.users, isAdmin, todaysCalls]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {isAdmin ? 'Company Overview' : 'Personal Desk'} · {companyName} ·{' '}
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Good to see you, {data.user.name.split(' ')[0]}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('reminders')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-700 dark:text-neutral-200 px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <BellRing className={`w-3.5 h-3.5 ${overdueReminders.length > 0 ? 'text-amber-500' : 'text-neutral-500'}`} />
            Reminders ({pendingReminders.length})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-700 dark:text-neutral-200 px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Target className="w-3.5 h-3.5 text-neutral-500" />
              Assign Targets
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('dialer')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            Launch Dialer
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
        <div className="p-5">
          <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>{isAdmin ? 'Team calls today' : 'Calls today'}</span>
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">{progressPct}%</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-white">
              {todaysCalls.length}
            </span>
            <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              / {dailyGoal} goal
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Connect rate</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-white">
            {connectRate}%
          </p>
          <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {answered} answered · {playableRecordings} recordings
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Meetings booked</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-white">
            {meetings}
          </p>
          <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {overdueFollowUps.length > 0 ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">{overdueFollowUps.length} overdue</span>
            ) : (
              <span>0 overdue</span>
            )}{' '}
            · {pendingFollowUps.length} open follow-ups
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Assigned caller IDs</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-white">
            {availableCallerIds}{' '}
            <span className="text-sm font-normal font-sans text-neutral-500 dark:text-neutral-400">available</span>
          </p>
          <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {busyCallerIds} busy · {data.callerIds.length} total lines
          </p>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  14-day calling activity
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {isAdmin ? 'Company-wide calls and connected conversations' : 'Your personal calls and connected conversations'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Full analytics <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="todayCallsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="todayConnGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#525252" strokeOpacity={0.22} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} interval={2} />
                  <YAxis tick={{ fontSize: 11, fill: '#737373' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0a0a0a',
                      border: '1px solid #262626',
                      borderRadius: '10px',
                      color: '#f5f5f5',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="calls" name="Total calls" stroke="#10b981" strokeWidth={2} fill="url(#todayCallsGrad)" />
                  <Area type="monotone" dataKey="connected" name="Connected" stroke="#d97706" strokeWidth={2} fill="url(#todayConnGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                {isAdmin ? 'Recent company calls' : 'Your recent calls'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                All history <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {visibleCalls.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">No calls logged yet</p>
                <p className="mt-1 text-xs text-neutral-500">Launch the Dialer to place your first authorized call.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 text-left text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="px-5 py-2.5">Contact</th>
                      {isAdmin && <th className="px-4 py-2.5">Rep</th>}
                      <th className="px-4 py-2.5">Provider</th>
                      <th className="px-4 py-2.5">Outcome</th>
                      <th className="px-5 py-2.5 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                    {visibleCalls.slice(0, 7).map((call) => (
                      <tr key={call.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors">
                        <td className="px-5 py-3">
                          <p className="font-medium text-neutral-900 dark:text-neutral-100">{call.contactNameSnapshot || call.contactName}</p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                            {call.destinationE164} · {call.direction}
                          </p>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                            {call.userNameSnapshot || call.userName}
                          </td>
                        )}
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300 capitalize whitespace-nowrap">
                          {call.providerId}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                          {call.outcome ? OUTCOME_LABELS[call.outcome] || call.outcome : call.status}
                        </td>
                        <td className="px-5 py-3 text-right text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                          {formatDuration(call.durationSeconds)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Rail */}
        <div className="space-y-6">
          {isAdmin && teamProgress.length > 0 && (
            <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Daily targets</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('team')}
                  className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Edit targets
                </button>
              </div>
              <div className="space-y-3.5">
                {teamProgress.map(({ user, today, goal, pct }) => (
                  <div key={user.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <UserAvatar name={user.name} size="sm" tone={user.role === 'ADMIN' ? 'emerald' : 'slate'} />
                        <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">{user.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-400 shrink-0">
                        {today}/{goal}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f]">
            <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Follow-ups due</h2>
              <button
                type="button"
                onClick={() => onNavigate('followups')}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Open queue
              </button>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
              {dueSoonFollowUps.length === 0 ? (
                <p className="p-5 text-xs text-neutral-500">All follow-ups completed.</p>
              ) : (
                dueSoonFollowUps.map((fu) => {
                  const isOverdue = new Date(fu.dueAt).getTime() < now;
                  const matchContact = data.contacts.find((c) => c.id === fu.contactId);
                  return (
                    <div key={fu.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {fu.contactName}
                        </p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">{fu.title}</p>
                        <p className={`text-[11px] mt-1 inline-flex items-center gap-1 ${isOverdue ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-neutral-500 dark:text-neutral-400'}`}>
                          <Clock className="w-3 h-3" />
                          {isOverdue ? 'Overdue' : 'Due'} · {new Date(fu.dueAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {matchContact && (
                          <button
                            type="button"
                            onClick={() => onStartCallingContact(matchContact)}
                            title="Dial contact"
                            className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCompleteFollowUp(fu.id)}
                          title="Mark complete"
                          className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f]">
            <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-2">
              <Voicemail className="w-4 h-4 text-neutral-400" />
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Recent voicemails</h2>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
              {data.voicemails.length === 0 ? (
                <p className="p-5 text-xs text-neutral-500">No voicemails yet.</p>
              ) : (
                data.voicemails.map((vm) => (
                  <div key={vm.id} className="p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">{vm.contactName}</span>
                      <span className="font-mono tabular-nums text-neutral-500">{formatDuration(vm.durationSeconds)}</span>
                    </div>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{vm.transcript}</p>
                    <p className="mt-1.5 text-[11px] text-neutral-400 dark:text-neutral-500">{vm.routingReason}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
