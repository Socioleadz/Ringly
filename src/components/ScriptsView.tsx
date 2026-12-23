import React, { useEffect, useState } from 'react';
import { FileText, Plus, Copy, Trash2, Save, Lock, Eye, Edit3 } from 'lucide-react';
import { toast } from 'sonner';
import { useScripts } from '../hooks/useScripts';
import { BootstrapPayload, CallScript } from '../lib/types';

interface ScriptsViewProps {
  data: BootstrapPayload;
  onRefresh: () => void;
}

const STARTER_TEMPLATES = [
  {
    title: 'Cold Call Opener — B2B Discovery',
    opening: 'Hi {{name}}, this is {{rep}} calling about {{company}}. Did I catch you at a bad time, or do you have 30 seconds?',
    sections: [
      {
        title: 'Problem Check',
        content: 'Ask how they handle outbound follow-ups and caller ID availability across reps today.',
        prompts: [
          'How are reps currently avoiding double-dialing the same lead?',
          'Where are missed callbacks usually getting routed?',
        ],
      },
    ],
    objections: [
      { trigger: 'We already have a system', response: 'Makes total sense. We help teams keep caller IDs locked, record cleanly, and track follow-ups in one place.' },
    ],
    closing: 'Open to a 15-minute walkthrough Thursday morning to compare it side by side?',
  },
  {
    title: 'Follow-Up Callback Script',
    opening: 'Hi {{name}}, {{rep}} following up as promised regarding {{company}}. Have two minutes to lock in next steps?',
    sections: [
      {
        title: 'Confirm Priorities',
        content: 'Recap the previous conversation and verify timeline + decision makers.',
        prompts: ['Has anything shifted on timeline since we last spoke?'],
      },
    ],
    objections: [
      { trigger: 'Send me pricing first', response: 'I will send our breakdown right after we hang up — which volume tier fits you best?' },
    ],
    closing: 'Let us put 15 minutes on the calendar Tuesday to review together.',
  },
];

export const ScriptsView: React.FC<ScriptsViewProps> = ({ data, onRefresh }) => {
  const { createScript, updateScript, duplicateScript, deleteScript } = useScripts();
  const [selectedId, setSelectedId] = useState<string>(data.scripts[0]?.id || '');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [sections, setSections] = useState<CallScript['sections']>([]);
  const [objections, setObjections] = useState<CallScript['objections']>([]);

  const selectedScript = data.scripts.find((s) => s.id === selectedId) || null;
  const sampleContact = data.contacts[0] || null;

  useEffect(() => {
    if (selectedScript) {
      setTitle(selectedScript.title);
      setCategoryId(selectedScript.categoryId || '');
      setOpening(selectedScript.opening);
      setClosing(selectedScript.closing);
      setSections(selectedScript.sections.map((sec) => ({ ...sec, prompts: [...sec.prompts] })));
      setObjections(selectedScript.objections.map((o) => ({ ...o })));
    } else if (data.scripts[0]) {
      setSelectedId(data.scripts[0].id);
    }
  }, [selectedScript?.id]);

  const handleCreate = async (template?: typeof STARTER_TEMPLATES[number]) => {
    try {
      const payload = template || {
        title: 'New Personal Call Script',
        opening: 'Hi {{name}}, this is {{rep}} calling for {{company}}.',
        sections: [{ title: 'Discovery Questions', content: 'Key talking points for this segment.', prompts: ['Question 1'] }],
        objections: [{ trigger: 'Send me an email', response: 'Happy to — what specifically would be most helpful to include?' }],
        closing: 'Would a 15-minute review this week work?',
      };
      const res = await createScript(payload);
      setSelectedId(res.script.id);
      setPreviewMode(false);
      onRefresh();
      toast.success('Private script created in your library.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create script.');
    }
  };

  const handleSave = async () => {
    if (!selectedScript) return;
    setSaving(true);
    try {
      await updateScript(selectedScript.id, {
        title,
        categoryId: categoryId || null,
        opening,
        closing,
        sections,
        objections,
      });
      onRefresh();
      toast.success('Saved to your personal script library.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save script.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!selectedScript) return;
    try {
      const res = await duplicateScript(selectedScript.id);
      setSelectedId(res.script.id);
      onRefresh();
      toast.success('Script duplicated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  const handleDelete = async () => {
    if (!selectedScript) return;
    try {
      await deleteScript(selectedScript.id);
      const remaining = data.scripts.filter((s) => s.id !== selectedScript.id);
      setSelectedId(remaining[0]?.id || '');
      onRefresh();
      toast.info('Script deleted from your library.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const mergeVars = (text: string) =>
    text
      .replaceAll('{{name}}', sampleContact?.name?.split(' ')[0] || 'Alex')
      .replaceAll('{{company}}', sampleContact?.company || 'Acme Corp')
      .replaceAll('{{rep}}', data.user.name.split(' ')[0]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-500" />
            Private to {data.user.name} · Editing your scripts never changes Admin or any teammate’s scripts
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            My Call Scripts
          </h1>
        </div>
        <button
          type="button"
          onClick={() => handleCreate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" /> New Script
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Script List */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Your library ({data.scripts.length})
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
              {data.scripts.length === 0 ? (
                <p className="p-5 text-xs text-neutral-500">No personal scripts yet. Create one or copy a starter template below.</p>
              ) : (
                data.scripts.map((s) => {
                  const active = s.id === selectedId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-50/80 dark:bg-emerald-500/10'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                      }`}
                    >
                      <p className={`text-[13px] font-medium truncate ${active ? 'text-emerald-700 dark:text-emerald-300' : 'text-neutral-900 dark:text-neutral-100'}`}>
                        {s.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        {s.sections.length} sections · {s.objections.length} objections
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-4 space-y-2.5">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">Copy starter template</p>
            <p className="text-[11px] text-neutral-500">Creates your own independent editable copy.</p>
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.title}
                type="button"
                onClick={() => handleCreate(tpl)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-left text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate">{tpl.title}</span>
                <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              </button>
            ))}
          </div>
        </aside>

        {/* Right Editor / Preview */}
        <section className="lg:col-span-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] overflow-hidden">
          {!selectedScript ? (
            <div className="p-14 text-center space-y-3">
              <FileText className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-600" />
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Select or create a personal script</p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex p-0.5 rounded-lg bg-neutral-100 dark:bg-[#080808] border border-neutral-200/70 dark:border-neutral-800 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer ${!previewMode ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500'}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer ${previewMode ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500'}`}
                  >
                    <Eye className="w-3.5 h-3.5" /> Live Preview
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/70 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>

              {previewMode ? (
                <div className="p-6 space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">{title}</h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Previewing variables with {sampleContact?.name || 'Alex'} at {sampleContact?.company || 'Acme Corp'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-neutral-50 dark:bg-[#080808] border border-neutral-200 dark:border-neutral-800 p-4">
                    <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mb-1">Opening</p>
                    <p className="text-sm text-neutral-800 dark:text-neutral-200 leading-relaxed">{mergeVars(opening)}</p>
                  </div>
                  {sections.map((sec, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">{sec.title}</h3>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{sec.content}</p>
                      <ul className="pl-5 list-disc text-xs text-neutral-700 dark:text-neutral-300 space-y-1">
                        {sec.prompts.map((p, i) => <li key={i}>{p}</li>)}
                      </ul>
                    </div>
                  ))}
                  {objections.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {objections.map((o, i) => (
                        <div key={i} className="rounded-lg bg-neutral-50 dark:bg-[#080808] border border-neutral-200 dark:border-neutral-800 p-3.5 text-xs">
                          <p className="font-semibold text-neutral-900 dark:text-white">“{o.trigger}”</p>
                          <p className="mt-1 text-neutral-600 dark:text-neutral-400 leading-relaxed">{o.response}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
                    <p className="text-xs font-medium text-neutral-500 mb-1">Closing</p>
                    <p className="text-sm text-neutral-800 dark:text-neutral-200">{mergeVars(closing)}</p>
                  </div>
                </div>
              ) : (
                <div className="p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">Script title</label>
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">Match category</label>
                      <select
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="">Any contact</option>
                        {data.categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Opening line <span className="font-normal text-neutral-400">(use {'{{name}}'}, {'{{company}}'}, {'{{rep}}'})</span>
                    </label>
                    <textarea
                      rows={3}
                      value={opening}
                      onChange={(e) => setOpening(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Sections */}
                  <div className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Talking points</h3>
                      <button
                        type="button"
                        onClick={() => setSections([...sections, { title: 'New Section', content: '', prompts: [''] }])}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        + Add section
                      </button>
                    </div>
                    {sections.map((sec, sIdx) => (
                      <div key={sIdx} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] p-4 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            value={sec.title}
                            onChange={(e) => {
                              const next = [...sections];
                              next[sIdx] = { ...next[sIdx], title: e.target.value };
                              setSections(next);
                            }}
                            className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#121212] px-3 py-1.5 text-xs font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => setSections(sections.filter((_, i) => i !== sIdx))}
                            className="text-xs text-neutral-400 hover:text-rose-600 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Guidance notes…"
                          value={sec.content}
                          onChange={(e) => {
                            const next = [...sections];
                            next[sIdx] = { ...next[sIdx], content: e.target.value };
                            setSections(next);
                          }}
                          className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#121212] px-3 py-1.5 text-xs"
                        />
                        <textarea
                          rows={2}
                          placeholder="Bullet prompts (one per line)…"
                          value={sec.prompts.join('\n')}
                          onChange={(e) => {
                            const next = [...sections];
                            next[sIdx] = { ...next[sIdx], prompts: e.target.value.split('\n') };
                            setSections(next);
                          }}
                          className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#121212] px-3 py-1.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Objections */}
                  <div className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Objection handlers</h3>
                      <button
                        type="button"
                        onClick={() => setObjections([...objections, { trigger: '', response: '' }])}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        + Add objection
                      </button>
                    </div>
                    {objections.map((obj, oIdx) => (
                      <div key={oIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                        <input
                          placeholder="When prospect says…"
                          value={obj.trigger}
                          onChange={(e) => {
                            const next = [...objections];
                            next[oIdx] = { ...next[oIdx], trigger: e.target.value };
                            setObjections(next);
                          }}
                          className="sm:col-span-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3 py-2 text-xs"
                        />
                        <input
                          placeholder="Your response…"
                          value={obj.response}
                          onChange={(e) => {
                            const next = [...objections];
                            next[oIdx] = { ...next[oIdx], response: e.target.value };
                            setObjections(next);
                          }}
                          className="sm:col-span-7 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setObjections(objections.filter((_, i) => i !== oIdx))}
                          className="sm:col-span-1 py-2 text-xs text-neutral-400 hover:text-rose-600 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">Closing</label>
                    <textarea
                      rows={2}
                      value={closing}
                      onChange={(e) => setClosing(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
