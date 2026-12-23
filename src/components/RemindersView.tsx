import React, { useMemo, useState } from 'react';
import {
  Bell,
  Plus,
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  Trash2,
  Edit3,
  X,
  AlertTriangle,
  CalendarClock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useReminders } from '../hooks/useReminders';
import { BootstrapPayload, Reminder, ReminderType } from '../lib/types';
import { DateTimePicker, formatZonedDisplay } from './DateTimePicker';

interface RemindersViewProps {
  data: BootstrapPayload;
  onRefresh: () => void;
}

const REMINDER_TYPES: Array<{ value: ReminderType; label: string }> = [
  { value: 'personal_followup', label: 'Personal Follow-Up' },
  { value: 'callback', label: 'Callback Reminder' },
  { value: 'task', label: 'General Task' },
  { value: 'target_goal', label: 'Target / Goal Check-in' },
  { value: 'activity', label: 'Upcoming Activity' },
  { value: 'custom', label: 'Custom' },
];

type TabKey = 'upcoming' | 'overdue' | 'completed' | 'all';

export const RemindersView: React.FC<RemindersViewProps> = ({ data, onRefresh }) => {
  const { createReminder, updateReminder, deleteReminder } = useReminders();
  const [tab, setTab] = useState<TabKey>('upcoming');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [type, setType] = useState<ReminderType>('task');
  const [dueAt, setDueAt] = useState('');
  const [contactId, setContactId] = useState('');

  const userTz = data.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const nowMs = Date.now();

  const reminders = data.reminders || [];

  const counts = useMemo(() => {
    let upcoming = 0;
    let overdue = 0;
    let completed = 0;
    for (const r of reminders) {
      if (r.status === 'completed') completed += 1;
      else if (new Date(r.dueAt).getTime() < nowMs) overdue += 1;
      else upcoming += 1;
    }
    return { upcoming, overdue, completed, all: reminders.length };
  }, [reminders, nowMs]);

  const filtered = useMemo(() => {
    return reminders
      .filter((r) => {
        if (tab === 'completed') return r.status === 'completed';
        if (tab === 'overdue') return r.status === 'pending' && new Date(r.dueAt).getTime() < nowMs;
        if (tab === 'upcoming') return r.status === 'pending' && new Date(r.dueAt).getTime() >= nowMs;
        return true;
      })
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  }, [reminders, tab, nowMs]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setNotes('');
    setType('task');
    const inTwoHours = new Date(Date.now() + 2 * 3600_000);
    inTwoHours.setMinutes(0, 0, 0);
    setDueAt(inTwoHours.toISOString());
    setContactId('');
    setModalOpen(true);
  };

  const openEdit = (r: Reminder) => {
    setEditing(r);
    setTitle(r.title);
    setNotes(r.notes);
    setType(r.type);
    setDueAt(r.dueAt);
    setContactId(r.contactId || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a reminder title.');
      return;
    }
    if (!dueAt) {
      toast.error('Please select a date and time.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: title.trim(),
        notes: notes.trim(),
        type,
        dueAt,
        timezone: userTz,
        contactId: contactId || null,
      };
      if (editing) {
        await updateReminder(editing.id, body);
        toast.success('Reminder updated.');
      } else {
        await createReminder(body);
        toast.success('Private reminder created.');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save reminder.');
    } finally {
      setSaving(false);
    }
  };

  const toggleComplete = async (r: Reminder) => {
    try {
      const nextStatus = r.status === 'completed' ? 'pending' : 'completed';
      await updateReminder(r.id, { status: nextStatus });
      toast.success(nextStatus === 'completed' ? 'Reminder completed.' : 'Reminder reopened.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (r: Reminder) => {
    try {
      await deleteReminder(r.id);
      toast.info('Reminder deleted.');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const typeLabel = (t: ReminderType) => REMINDER_TYPES.find((x) => x.value === t)?.label || 'Custom';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Strictly private to {data.user.name} · Hidden from all other users and Admins
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            My Reminders
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-semibold shadow-xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> New Reminder
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f]">
          {(
            [
              { key: 'upcoming', label: 'Upcoming', count: counts.upcoming },
              { key: 'overdue', label: 'Overdue', count: counts.overdue },
              { key: 'completed', label: 'Completed', count: counts.completed },
              { key: 'all', label: 'All', count: counts.all },
            ] as Array<{ key: TabKey; label: string; count: number }>
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                tab === t.key
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {t.label}
              <span
                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                  tab === t.key
                    ? 'bg-white/20 text-white'
                    : t.key === 'overdue' && t.count > 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
          Times displayed in {userTz}
        </p>
      </div>

      {/* List */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-14 text-center space-y-2">
            <Bell className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-700" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              No {tab === 'all' ? '' : tab} reminders
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-500">
              Create a personal reminder to track callbacks, tasks, or daily goals privately.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {filtered.map((r) => {
              const isOverdue = r.status === 'pending' && new Date(r.dueAt).getTime() < nowMs;
              return (
                <li
                  key={r.id}
                  className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-neutral-50/70 dark:hover:bg-[#141414] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleComplete(r)}
                      aria-label={r.status === 'completed' ? 'Mark pending' : 'Mark completed'}
                      className="mt-0.5 text-neutral-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer shrink-0"
                    >
                      {r.status === 'completed' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          r.status === 'completed'
                            ? 'line-through text-neutral-400 dark:text-neutral-500'
                            : 'text-neutral-900 dark:text-white'
                        }`}
                      >
                        {r.title}
                      </p>
                      {r.notes && (
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          {r.notes}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isOverdue
                              ? 'text-amber-600 dark:text-amber-400'
                              : r.status === 'completed'
                              ? 'text-neutral-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isOverdue ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {formatZonedDisplay(r.dueAt, userTz)}
                          {isOverdue && ' · Overdue'}
                        </span>
                        <span className="text-neutral-300 dark:text-neutral-700">•</span>
                        <span>{typeLabel(r.type)}</span>
                        {r.contactNameSnapshot && (
                          <>
                            <span className="text-neutral-300 dark:text-neutral-700">•</span>
                            <span>Contact: {r.contactNameSnapshot}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      title="Edit or reschedule"
                      className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      {isOverdue ? <CalendarClock className="w-4 h-4 text-amber-500" /> : <Edit3 className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r)}
                      title="Delete reminder"
                      className="p-2 rounded-lg text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                {editing ? 'Edit / Reschedule Reminder' : 'New Personal Reminder'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Only your account can see or receive notifications for this reminder.
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Title *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Call back prospect with revised quote"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as ReminderType)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
                >
                  {REMINDER_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Contact (optional)
                </label>
                <select
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
                >
                  <option value="">No contact linked</option>
                  {data.contacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ''}</option>
                  ))}
                </select>
              </div>
            </div>

            <DateTimePicker
              label="Date & Time *"
              value={dueAt}
              onChange={setDueAt}
              timezone={userTz}
              clearable={false}
            />

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Notes (optional)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Personal context or checklist…"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Reminder'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
