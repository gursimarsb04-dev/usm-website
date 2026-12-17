'use client';
// Director form builder: edit questions, branching and settings with a live
// preview. Saves the whole definition with PATCH /api/portal/forms/:id.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import FormRunner from '@/components/forms/FormRunner';
import {
  newQuestionId,
  OPTION_PRESETS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  questionOptions,
  REGISTRATION_FIELDS,
  validateFormDef,
  type FormDef,
  type FormStatus,
  type OptionPreset,
  type Question,
  type QuestionType,
  type RegistrationField,
} from '@/lib/forms';

type EventOption = { slug: string; title: string; price: string };

const field = 'w-full rounded-lg border border-teal/20 bg-white px-3 py-2 text-sm text-teal-ink focus:outline-none focus:ring-2 focus:ring-teal/30';
const lbl = 'grid gap-1 text-xs font-semibold text-teal-ink/80';

function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function FormBuilder({
  initial,
  events,
  responseCount,
  siteUrl,
}: {
  initial: FormDef;
  events: EventOption[];
  responseCount: number;
  siteUrl: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormDef>(initial);
  const [closesLocal, setClosesLocal] = useState(toLocalInput(initial.closes_at));
  const [notifyText, setNotifyText] = useState((initial.settings.notifyEmails ?? []).join(', '));
  const [openId, setOpenId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const problems = useMemo(() => validateFormDef(form), [form]);
  const link = `${siteUrl}/f/${form.slug}`;

  function update(patch: Partial<FormDef>) {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
    setMsg(null);
  }
  function updateQ(id: string, patch: Partial<Question>) {
    update({ questions: form.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  }
  function move(i: number, dir: -1 | 1) {
    const qs = [...form.questions];
    const j = i + dir;
    if (j < 0 || j >= qs.length) return;
    [qs[i], qs[j]] = [qs[j], qs[i]];
    update({ questions: qs });
  }
  function addQuestion(type: QuestionType) {
    const q: Question = {
      id: newQuestionId(),
      type,
      label: '',
      required: type !== 'statement',
      ...(type === 'single' || type === 'multi' || type === 'dropdown' ? { options: ['Option 1', 'Option 2'] } : {}),
    };
    update({ questions: [...form.questions, q] });
    setOpenId(q.id);
  }
  function duplicateQ(i: number) {
    const src = form.questions[i];
    const copy: Question = { ...src, id: newQuestionId(), mapTo: undefined, label: `${src.label} (copy)` };
    const qs = [...form.questions];
    qs.splice(i + 1, 0, copy);
    update({ questions: qs });
    setOpenId(copy.id);
  }
  function removeQ(i: number) {
    const q = form.questions[i];
    const dependents = form.questions.filter((x) => x.showIf?.questionId === q.id);
    const warn = dependents.length ? `\n\n${dependents.length} later question(s) only show based on this one and will always show instead.` : '';
    if (!confirm(`Delete "${q.label || 'this question'}"?${warn}`)) return;
    update({
      questions: form.questions
        .filter((_, k) => k !== i)
        .map((x) => (x.showIf?.questionId === q.id ? { ...x, showIf: null } : x)),
    });
  }

  async function save(statusOverride?: FormStatus) {
    setSaving(true);
    setMsg(null);
    const status = statusOverride ?? form.status;
    const body = {
      ...form,
      status,
      closes_at: closesLocal ? new Date(closesLocal).toISOString() : null,
      settings: {
        ...form.settings,
        notifyEmails: notifyText
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };
    const res = await fetch(`/api/portal/forms/${form.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setMsg({ tone: 'err', text: data.error || 'Save failed' });
      return;
    }
    setForm((f) => ({ ...f, status, updated_at: data.updated_at }));
    setDirty(false);
    setMsg({ tone: 'ok', text: statusOverride === 'open' ? 'Saved and open for responses.' : statusOverride === 'closed' ? 'Saved and closed.' : 'Saved.' });
    router.refresh();
  }

  async function del() {
    if (!confirm('Delete this form permanently?')) return;
    const res = await fetch(`/api/portal/forms/${form.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg({ tone: 'err', text: data.error || 'Delete failed' });
    setDirty(false);
    router.push('/portal/forms');
  }

  const isOpen = form.status === 'open';

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* ── Editor ── */}
      <div className="grid content-start gap-5">
        <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 rounded-2xl border border-teal/10 bg-white/95 p-3 backdrop-blur">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${isOpen ? 'bg-emerald-100 text-emerald-800' : form.status === 'draft' ? 'bg-mist text-teal-ink' : 'bg-amber-100 text-amber-800'}`}>
            {form.status}
          </span>
          <button type="button" onClick={() => save()} disabled={saving || !dirty} className="rounded-full bg-teal px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
          </button>
          {isOpen ? (
            <button type="button" onClick={() => save('closed')} disabled={saving} className="rounded-full border border-amber-500/40 px-4 py-1.5 text-sm font-semibold text-amber-800">
              Close form
            </button>
          ) : (
            <button type="button" onClick={() => save('open')} disabled={saving || problems.length > 0} className="rounded-full border border-teal/30 px-4 py-1.5 text-sm font-semibold text-teal disabled:opacity-50">
              {dirty ? 'Save & open' : 'Open form'}
            </button>
          )}
          <Link href={`/portal/forms/${form.id}/responses`} className="ml-auto text-sm font-semibold text-teal hover:underline">
            {responseCount} responses →
          </Link>
        </div>
        {msg && <p className={`text-sm font-medium ${msg.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
        {problems.length > 0 && (
          <ul className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
            {problems.map((p) => (
              <li key={p}>• {p}</li>
            ))}
          </ul>
        )}

        <section className="grid gap-3 rounded-2xl border border-teal/10 bg-white p-5">
          <h2 className="font-display text-lg font-semibold text-teal">Basics</h2>
          <label className={lbl}>
            Title
            <input className={field} value={form.title} onChange={(e) => update({ title: e.target.value })} />
          </label>
          <label className={lbl}>
            Description <span className="font-normal text-teal-soft">(shown on the /f/ page)</span>
            <textarea className={field} rows={2} value={form.description ?? ''} onChange={(e) => update({ description: e.target.value })} />
          </label>
          <label className={lbl}>
            Link name
            <div className="flex items-center gap-1">
              <span className="text-xs text-teal-soft">/f/</span>
              <input className={field} value={form.slug} onChange={(e) => update({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
            </div>
          </label>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <code className="rounded bg-mist px-2 py-1 text-teal-ink">{link}</code>
            <button
              type="button"
              className="font-semibold text-teal underline"
              onClick={() => {
                navigator.clipboard?.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'Copied' : 'Copy link'}
            </button>
            {isOpen && (
              <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer" className="font-semibold text-teal underline">
                Open
              </a>
            )}
          </div>
          <label className={lbl}>
            Stop accepting responses on <span className="font-normal text-teal-soft">(optional, your local time)</span>
            <input
              type="datetime-local"
              className={field}
              value={closesLocal}
              onChange={(e) => {
                setClosesLocal(e.target.value);
                setDirty(true);
              }}
            />
          </label>
          <label className={lbl}>
            Event registration <span className="font-normal text-teal-soft">(adds payment, ticket tiers and discount codes)</span>
            <select className={field} value={form.event_slug ?? ''} onChange={(e) => update({ event_slug: e.target.value || null })}>
              <option value="">Not an event registration</option>
              {events.map((ev) => (
                <option key={ev.slug} value={ev.slug}>
                  {ev.title} ({ev.price})
                </option>
              ))}
            </select>
          </label>
          {form.event_slug && (
            <p className="rounded-lg bg-mist px-3 py-2 text-xs text-teal-ink/80">
              Prices and discount codes come from the event catalog, never from the form. Set <strong>Save answer as</strong> on your questions (at least Full name and Email) so registrations fill in. Answering &quot;No&quot; to a question saved as <em>Needs housing</em> picks the No Hotel price.
            </p>
          )}
        </section>

        <section className="grid gap-3 rounded-2xl border border-teal/10 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-teal">Questions</h2>
            <span className="text-xs text-teal-soft">{form.questions.length} total</span>
          </div>
          <ol className="grid gap-2">
            {form.questions.map((q, i) => (
              <QuestionCard
                key={q.id}
                q={q}
                index={i}
                earlier={form.questions.slice(0, i)}
                open={openId === q.id}
                linkedToEvent={!!form.event_slug}
                usedMaps={new Set(form.questions.filter((x) => x.id !== q.id && x.mapTo).map((x) => x.mapTo as string))}
                onToggle={() => setOpenId(openId === q.id ? null : q.id)}
                onChange={(p) => updateQ(q.id, p)}
                onUp={() => move(i, -1)}
                onDown={() => move(i, 1)}
                onDuplicate={() => duplicateQ(i)}
                onDelete={() => removeQ(i)}
                isFirst={i === 0}
                isLast={i === form.questions.length - 1}
              />
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2 border-t border-teal/10 pt-3">
            <span className="text-xs font-semibold text-teal-ink/70">Add:</span>
            {(['short_text', 'long_text', 'email', 'phone', 'single', 'multi', 'dropdown', 'yes_no', 'date', 'number', 'url', 'consent', 'statement'] as QuestionType[]).map((t) => (
              <button key={t} type="button" onClick={() => addQuestion(t)} className="rounded-full border border-teal/20 px-3 py-1 text-xs font-semibold text-teal hover:bg-mist">
                + {QUESTION_TYPE_LABELS[t].replace(/ \(.*\)$/, '')}
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-3 rounded-2xl border border-teal/10 bg-white p-5">
          <h2 className="font-display text-lg font-semibold text-teal">After someone submits</h2>
          <label className={lbl}>
            Submit button text
            <input className={field} placeholder="Submit" value={form.settings.submitLabel ?? ''} onChange={(e) => update({ settings: { ...form.settings, submitLabel: e.target.value } })} />
          </label>
          <label className={lbl}>
            Thank-you heading
            <input className={field} placeholder="Thanks, we got your response." value={form.settings.thankYouTitle ?? ''} onChange={(e) => update({ settings: { ...form.settings, thankYouTitle: e.target.value } })} />
          </label>
          <label className={lbl}>
            Thank-you message
            <textarea className={field} rows={2} value={form.settings.thankYouMessage ?? ''} onChange={(e) => update({ settings: { ...form.settings, thankYouMessage: e.target.value } })} />
          </label>
          <label className="flex items-center gap-2 text-sm text-teal-ink">
            <input
              type="checkbox"
              checked={form.settings.sendConfirmation !== false}
              onChange={(e) => update({ settings: { ...form.settings, sendConfirmation: e.target.checked } })}
            />
            Email the respondent a copy of their answers
          </label>
          <label className={lbl}>
            Email each new response to <span className="font-normal text-teal-soft">(comma-separated)</span>
            <input
              className={field}
              value={notifyText}
              placeholder="team@unitedsikhmovement.org"
              onChange={(e) => {
                setNotifyText(e.target.value);
                setDirty(true);
              }}
            />
          </label>
        </section>

        <div className="flex justify-end">
          <button type="button" onClick={del} className="text-xs font-semibold text-red-700 hover:underline">
            Delete form
          </button>
        </div>
      </div>

      {/* ── Live preview ── */}
      <div className="lg:sticky lg:top-0 lg:self-start">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-teal">Live preview</h2>
          <button type="button" onClick={() => setPreviewKey((k) => k + 1)} className="text-xs font-semibold text-teal-soft hover:text-gold-deep">
            Restart
          </button>
        </div>
        <FormRunner key={previewKey} form={form} preview onPreviewReset={() => setPreviewKey((k) => k + 1)} />
        <p className="mt-2 text-xs text-teal-soft">Preview answers aren&apos;t saved.</p>
      </div>
    </div>
  );
}

function QuestionCard({
  q,
  index,
  earlier,
  open,
  linkedToEvent,
  usedMaps,
  onToggle,
  onChange,
  onUp,
  onDown,
  onDuplicate,
  onDelete,
  isFirst,
  isLast,
}: {
  q: Question;
  index: number;
  earlier: Question[];
  open: boolean;
  linkedToEvent: boolean;
  usedMaps: Set<string>;
  onToggle: () => void;
  onChange: (p: Partial<Question>) => void;
  onUp: () => void;
  onDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const hasOptions = q.type === 'single' || q.type === 'multi' || q.type === 'dropdown';
  const branchSource = earlier.find((e) => e.id === q.showIf?.questionId);
  const branchChoices = branchSource
    ? branchSource.type === 'yes_no'
      ? ['yes', 'no']
      : ['single', 'multi', 'dropdown'].includes(branchSource.type)
        ? questionOptions(branchSource)
        : null
    : null;
  const iconBtn = 'h-7 w-7 rounded-md text-sm font-bold text-teal hover:bg-mist disabled:opacity-30';

  return (
    <li className={`rounded-xl border ${open ? 'border-teal/40' : 'border-teal/10'} bg-sand/40`}>
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open}>
          <span className="w-6 shrink-0 text-xs font-bold text-gold-deep">{index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-teal-ink">{q.label || <em className="text-teal-ink/40">Untitled question</em>}</span>
            <span className="block text-[11px] text-teal-soft">
              {QUESTION_TYPE_LABELS[q.type]}
              {q.required ? ' · required' : ''}
              {q.showIf ? ' · conditional' : ''}
              {q.mapTo ? ` · saves as ${REGISTRATION_FIELDS[q.mapTo]}` : ''}
            </span>
          </span>
        </button>
        <button type="button" className={iconBtn} onClick={onUp} disabled={isFirst} aria-label="Move up">
          ↑
        </button>
        <button type="button" className={iconBtn} onClick={onDown} disabled={isLast} aria-label="Move down">
          ↓
        </button>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-teal/10 px-3 py-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <label className={lbl}>
              Question
              <input autoFocus className={field} value={q.label} onChange={(e) => onChange({ label: e.target.value })} />
            </label>
            <label className={lbl}>
              Type
              <select
                className={field}
                value={q.type}
                onChange={(e) => {
                  const type = e.target.value as QuestionType;
                  const needsOptions = type === 'single' || type === 'multi' || type === 'dropdown';
                  onChange({ type, ...(needsOptions && !q.options?.length && !q.optionsPreset ? { options: ['Option 1', 'Option 2'] } : {}) });
                }}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={lbl}>
            Help text <span className="font-normal text-teal-soft">(optional)</span>
            <input className={field} value={q.help ?? ''} onChange={(e) => onChange({ help: e.target.value })} />
          </label>
          {['short_text', 'long_text', 'email', 'phone', 'url', 'number', 'dropdown'].includes(q.type) && (
            <label className={lbl}>
              Placeholder <span className="font-normal text-teal-soft">(optional)</span>
              <input className={field} value={q.placeholder ?? ''} onChange={(e) => onChange({ placeholder: e.target.value })} />
            </label>
          )}

          {hasOptions && (
            <div className="grid gap-2">
              <label className={lbl}>
                Options
                <select
                  className={field}
                  value={q.optionsPreset ?? ''}
                  onChange={(e) => onChange({ optionsPreset: (e.target.value || undefined) as OptionPreset | undefined })}
                >
                  <option value="">My own list</option>
                  {Object.keys(OPTION_PRESETS).map((p) => (
                    <option key={p} value={p}>
                      Shared list: {p} ({OPTION_PRESETS[p as OptionPreset].length})
                    </option>
                  ))}
                </select>
              </label>
              {!q.optionsPreset && (
                <label className={lbl}>
                  One option per line
                  <textarea
                    className={field}
                    rows={Math.min(8, Math.max(3, (q.options?.length ?? 0) + 1))}
                    value={(q.options ?? []).join('\n')}
                    onChange={(e) => onChange({ options: e.target.value.split('\n') })}
                  />
                </label>
              )}
              <label className="flex items-center gap-2 text-sm text-teal-ink">
                <input type="checkbox" checked={!!q.allowOther} onChange={(e) => onChange({ allowOther: e.target.checked })} />
                Let people type their own &quot;Other&quot; answer
              </label>
            </div>
          )}

          {q.type !== 'statement' && (
            <label className="flex items-center gap-2 text-sm text-teal-ink">
              <input type="checkbox" checked={!!q.required} onChange={(e) => onChange({ required: e.target.checked })} />
              Required
            </label>
          )}

          {/* Branching */}
          <div className="grid gap-2 rounded-lg bg-white p-3">
            <label className={lbl}>
              Only show this question if…
              <select
                className={field}
                value={q.showIf?.questionId ?? ''}
                onChange={(e) => onChange({ showIf: e.target.value ? { questionId: e.target.value, equals: [] } : null })}
              >
                <option value="">Always show</option>
                {earlier
                  .filter((e) => e.type !== 'statement' && e.type !== 'consent')
                  .map((e, i) => (
                    <option key={e.id} value={e.id}>
                      {e.label || `Question ${i + 1}`}
                    </option>
                  ))}
              </select>
            </label>
            {q.showIf && branchSource && (
              <div className="grid gap-1 text-sm">
                <span className="text-xs font-semibold text-teal-ink/80">…the answer is any of:</span>
                {branchChoices ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {branchChoices.map((c) => (
                      <label key={c} className="flex items-center gap-1.5 text-teal-ink">
                        <input
                          type="checkbox"
                          checked={q.showIf!.equals.includes(c)}
                          onChange={(e) =>
                            onChange({
                              showIf: {
                                questionId: q.showIf!.questionId,
                                equals: e.target.checked ? [...q.showIf!.equals, c] : q.showIf!.equals.filter((x) => x !== c),
                              },
                            })
                          }
                        />
                        {c === 'yes' ? 'Yes' : c === 'no' ? 'No' : c}
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    className={field}
                    placeholder="Exact answers, comma-separated"
                    value={q.showIf.equals.join(', ')}
                    onChange={(e) =>
                      onChange({
                        showIf: { questionId: q.showIf!.questionId, equals: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) },
                      })
                    }
                  />
                )}
              </div>
            )}
          </div>

          {linkedToEvent && q.type !== 'statement' && (
            <label className={lbl}>
              Save answer as <span className="font-normal text-teal-soft">(fills the registration record)</span>
              <select className={field} value={q.mapTo ?? ''} onChange={(e) => onChange({ mapTo: (e.target.value || null) as RegistrationField | null })}>
                <option value="">Just keep it with the response</option>
                {Object.entries(REGISTRATION_FIELDS).map(([k, v]) => (
                  <option key={k} value={k} disabled={usedMaps.has(k)}>
                    {v}
                    {usedMaps.has(k) ? ' (used)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex gap-3 text-xs">
            <button type="button" onClick={onDuplicate} className="font-semibold text-teal hover:underline">
              Duplicate
            </button>
            <button type="button" onClick={onDelete} className="font-semibold text-red-700 hover:underline">
              Delete
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
