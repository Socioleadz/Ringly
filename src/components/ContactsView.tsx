import React, { useMemo, useState } from 'react';
import { PhoneCall, Plus, Upload, Download, Search, X, Archive, Ban, Play } from 'lucide-react';
import { toast } from 'sonner';
import { useContacts } from '../hooks/useContacts';
import { useSuppression } from '../hooks/useSuppression';
import { useCalls } from '../hooks/useCalls';
import { OUTCOME_LABELS, formatDuration, parseCsvText } from '../lib/dtmf';
import { BootstrapPayload, CallRecord, Contact, ContactStage } from '../lib/types';
import { AudioPlayerModal, RecordingGrant, UserAvatar } from './AudioPlayerModal';

interface ContactsViewProps {
  data: BootstrapPayload;
  onRefresh: () => void;
  onCallContact: (contact: Contact) => void;
}

const STAGES: ContactStage[] = ['New', 'Contacted', 'Talked', 'Follow-up', 'Meeting', 'Qualified', 'Closed', 'Not interested'];

export const ContactsView: React.FC<ContactsViewProps> = ({ data, onRefresh, onCallContact }) => {
  const { createContact, updateContact, importCsv, exportCsv } = useContacts();
  const { addSuppression } = useSuppression();
  const { requestRecordingAccess } = useCalls();
  const isAdmin = data.user.role === 'ADMIN';
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [detailContact, setDetailContact] = useState<Contact | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [playbackGrant, setPlaybackGrant] = useState<RecordingGrant | null>(null);
  const [openingCallId, setOpeningCallId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', company: '', jobTitle: '', phone: '', email: '', city: '', state: '', country: 'US', categoryId: '', note: '' });

  const [showImport, setShowImport] = useState(false);
  const [csvRaw, setCsvRaw] = useState('company,name,phone,email,country,notes\nNorthwind Labs,Nina Patel,+14155550191,nina@northwind.example,US,Requested callback\nBlocked Test,Do Not Call,+18005550199,dnc@example.com,US,Should stay suppressed');
  const [importBusy, setImportBusy] = useState(false);

  const suppressedSet = useMemo(
    () => new Set(data.suppression.filter((s) => s.active).map((s) => s.phoneE164)),
    [data.suppression]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.contacts.filter((c) => {
      if (categoryFilter && c.categoryId !== categoryFilter) return false;
      if (stageFilter && c.stage !== stageFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.phoneE164.includes(q) ||
          c.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.contacts, search, categoryFilter, stageFilter]);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createContact({ ...form, categoryId: form.categoryId || null });
      toast.success('Contact added and synced.');
      setShowAdd(false);
      setForm({ name: '', company: '', jobTitle: '', phone: '', email: '', city: '', state: '', country: 'US', categoryId: '', note: '' });
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create contact.');
    }
  };

  const handleUpdateContact = async (contactId: string, patch: Record<string, unknown>) => {
    try {
      const res = await updateContact(contactId, patch);
      if (detailContact?.id === contactId) setDetailContact(res.contact);
      onRefresh();
      toast.success('Contact updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleExport = async (scope: 'all' | 'assigned') => {
    try {
      const csv = await exportCsv(scope);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `contacts-${scope}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Formula-neutralized CSV exported and audited.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export blocked by permissions.');
    }
  };

  const handleCsvImport = async () => {
    setImportBusy(true);
    try {
      const { rows } = parseCsvText(csvRaw);
      if (rows.length === 0) {
        toast.error('Paste valid CSV rows including a header row.');
        return;
      }
      const report = await importCsv(rows);
      toast.success(
        `Imported ${report.inserted} contact(s). Duplicates skipped: ${report.duplicatesSkipped}. Suppressed kept active: ${report.suppressedFlagged}. Errors: ${report.errors.length}.`
      );
      setShowImport(false);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleSuppress = async (phoneE164: string) => {
    try {
      await addSuppression({
        phone: phoneE164,
        reason: 'ASKED_NOT_TO_CALL',
        note: 'Added directly from Contacts view.',
      });
      toast.warning(`${phoneE164} added to suppression list.`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to suppress number.');
    }
  };

  const handlePlayRecording = async (call: CallRecord) => {
    setOpeningCallId(call.id);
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
      setOpeningCallId(null);
    }
  };

  const parsedPreview = useMemo(() => parseCsvText(csvRaw), [csvRaw]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Company contact directory · {data.contacts.length} active contacts
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">Contacts</h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(isAdmin || data.workspace.settings.allowUsersCsvImport) && (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Import CSV
            </button>
          )}
          {(isAdmin || data.workspace.settings.allowUsersExportAssigned) && (
            <button
              type="button"
              onClick={() => handleExport(isAdmin ? 'all' : 'assigned')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Contact
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, company, email, or E.164 phone…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">All categories</option>
          {data.categories.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">All stages</option>
          {STAGES.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
      </div>

      {/* Data Table */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-[#0f0f0f] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-left text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <th className="px-5 py-3">Contact & Company</th>
                <th className="px-4 py-3">Phone (E.164)</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Last contacted</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-xs text-neutral-500">
                    No contacts match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const cat = data.categories.find((x) => x.id === c.categoryId);
                  const categoryLabel = cat?.name || c.categoryNameSnapshot || '—';
                  const assignee = data.users.find((u) => u.id === c.assignedUserId);
                  const isSuppressed = suppressedSet.has(c.phoneE164);
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors cursor-pointer"
                      onClick={() => setDetailContact(c)}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar name={c.name} size="sm" tone={isSuppressed ? 'slate' : 'emerald'} />
                          <div>
                            <p className="font-medium text-neutral-900 dark:text-neutral-100">{c.name}</p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {c.company}{c.country ? ` · ${c.country}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        {c.phoneE164}
                        {isSuppressed && (
                          <span className="ml-2 text-rose-600 dark:text-rose-400 font-sans font-medium">DNC</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {categoryLabel}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        {c.stage}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                        {assignee?.name ?? 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap font-mono tabular-nums">
                        {c.lastContactedAt ? new Date(c.lastContactedAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onCallContact(c)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <PhoneCall className="w-3 h-3" /> Call
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contact Detail Drawer */}
      {detailContact && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
          onClick={() => setDetailContact(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0f0f0f] border-l border-neutral-200 dark:border-neutral-800 h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <UserAvatar name={detailContact.name} size="md" tone="emerald" />
                <div>
                  <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">{detailContact.name}</h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {detailContact.jobTitle ? `${detailContact.jobTitle} · ` : ''}{detailContact.company}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-xs text-neutral-700 dark:text-neutral-300">
                    {detailContact.phoneE164} · {detailContact.timezone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailContact(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-500 mb-1">Stage</label>
                <select
                  value={detailContact.stage}
                  onChange={(e) => handleUpdateContact(detailContact.id, { stage: e.target.value })}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-2.5 py-2 text-xs text-neutral-800 dark:text-neutral-200"
                >
                  {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-xs text-neutral-500 mb-1">Assigned Rep (Admin)</label>
                  <select
                    value={detailContact.assignedUserId || ''}
                    onChange={(e) => handleUpdateContact(detailContact.id, { assignedUserId: e.target.value || null })}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-2.5 py-2 text-xs text-neutral-800 dark:text-neutral-200"
                  >
                    <option value="">Unassigned (shared)</option>
                    {data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onCallContact(detailContact);
                  setDetailContact(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                <PhoneCall className="w-3.5 h-3.5" /> Call now
              </button>
              <button
                type="button"
                onClick={() => handleSuppress(detailContact.phoneE164)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" /> Add to DNC
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleUpdateContact(detailContact.id, { archived: true });
                  setDetailContact(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" /> Archive
              </button>
            </div>

            {/* Shared Notes */}
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">Shared team notes</h3>
              <div className="flex gap-2">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add a shared note visible to the team…"
                  className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!noteInput.trim()) return;
                    await handleUpdateContact(detailContact.id, { noteText: noteInput });
                    setNoteInput('');
                  }}
                  className="rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-black px-3 py-2 text-xs font-medium cursor-pointer"
                >
                  Save
                </button>
              </div>
              <div className="space-y-2">
                {detailContact.sharedNotes.length === 0 ? (
                  <p className="text-xs text-neutral-400">No shared notes yet.</p>
                ) : (
                  detailContact.sharedNotes.map((n) => (
                    <div key={n.id} className="rounded-lg bg-neutral-50 dark:bg-[#080808] border border-neutral-200 dark:border-neutral-800 p-3 text-xs">
                      <p className="text-neutral-800 dark:text-neutral-200">{n.text}</p>
                      <p className="mt-1 text-neutral-500">{n.authorName} · {new Date(n.createdAt).toLocaleString()}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Permitted Call History */}
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {isAdmin ? 'All company call history' : 'Your private call history'}
              </h3>
              {data.calls.filter((c) => c.destinationE164 === detailContact.phoneE164).length === 0 ? (
                <p className="text-xs text-neutral-400">No permitted call records for this contact.</p>
              ) : (
                <div className="space-y-2">
                  {data.calls
                    .filter((c) => c.destinationE164 === detailContact.phoneE164)
                    .map((c) => {
                      const canPlay = Boolean(
                        c.recording && (c.recording.status === 'completed' || (c.recording.segments && c.recording.segments.length > 0))
                      );
                      return (
                        <div
                          key={c.id}
                          className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] p-3 text-xs flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-neutral-900 dark:text-neutral-100">
                              {c.outcome ? OUTCOME_LABELS[c.outcome] : c.status} · {formatDuration(c.durationSeconds)} ·{' '}
                              <span className="capitalize">{c.providerId}</span>
                            </p>
                            <p className="text-neutral-500 mt-0.5">
                              {c.userNameSnapshot || c.userName} · {new Date(c.startedAt).toLocaleString()}
                            </p>
                            {c.privateNotes && (
                              <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">{c.privateNotes}</p>
                            )}
                          </div>
                          {canPlay && (
                            <button
                              type="button"
                              disabled={openingCallId === c.id}
                              onClick={() => handlePlayRecording(c)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-60"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              {openingCallId === c.id ? '…' : 'Play'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Contact Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowAdd(false)}
        >
          <form
            onSubmit={handleAddContact}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Add Contact</h2>
            <div className="grid grid-cols-2 gap-3">
              <input required type="text" placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
              <input type="text" placeholder="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
              <input required type="tel" placeholder="Phone (+14155550199)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm font-mono" />
              <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
              <select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
                <option value="US">United States (US)</option>
                <option value="CA">Canada (CA)</option>
                <option value="GB">United Kingdom (GB)</option>
                <option value="AU">Australia (AU)</option>
                <option value="DE">Germany (DE)</option>
              </select>
              <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm">
                <option value="">Category (optional)</option>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <textarea placeholder="Shared note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#080808] px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-neutral-500 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer">Create contact</button>
            </div>
          </form>
        </div>
      )}

      {/* CSV Import Modal */}
      {showImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowImport(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-6 space-y-4"
          >
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">Import Contacts via CSV</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Parsed in browser and re-validated row by row on the backend. Importing can never remove or override suppression list entries.
            </p>
            <textarea
              value={csvRaw}
              onChange={(e) => setCsvRaw(e.target.value)}
              rows={6}
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3 py-2 text-xs font-mono"
            />
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Preview detected: <strong>{parsedPreview.rows.length}</strong> row(s) · Columns: {parsedPreview.headers.join(', ')}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowImport(false)} className="px-4 py-2 text-xs font-medium text-neutral-500 cursor-pointer">Cancel</button>
              <button
                type="button"
                disabled={importBusy}
                onClick={handleCsvImport}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {importBusy ? 'Validating…' : 'Validate & Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      {playbackGrant && (
        <AudioPlayerModal grant={playbackGrant} onClose={() => setPlaybackGrant(null)} />
      )}
    </div>
  );
};
