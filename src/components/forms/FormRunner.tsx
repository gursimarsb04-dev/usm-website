'use client';
// One-question-at-a-time form runner (the Typeform-style experience).
// Keyboard: Enter = next (Ctrl/⌘+Enter in long answers), A–Z picks a choice,
// Y/N answers yes/no, Shift+Tab / the ↑ button goes back. Progress is saved
// to localStorage so a refresh or accidental close doesn't lose answers.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  answerToText,
  isAnswerable,
  OTHER_PREFIX,
  questionOptions,
  validateAnswer,
  visibleQuestions,
  type Answers,
  type AnswerValue,
  type FormDef,
  type Question,
} from '@/lib/forms';

type Phase = 'questions' | 'review' | 'submitting' | 'done';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export default function FormRunner({
  form,
  preview = false,
  onPreviewReset,
}: {
  form: Pick<FormDef, 'slug' | 'title' | 'questions' | 'settings' | 'updated_at'>;
  preview?: boolean;
  onPreviewReset?: () => void;
}) {
  const storageKey = `usm-form:${form.slug}`;
  const [answers, setAnswers] = useState<Answers>({});
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('questions');
  const [error, setError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [doneNote, setDoneNote] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  // Don't write to storage until saved progress has been read back, or the
  // first (empty) render would overwrite it.
  const [ready, setReady] = useState(preview);
  const [needsReload, setNeedsReload] = useState(false);
  const honeypot = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => visibleQuestions(form.questions, answers), [form.questions, answers]);
  const current: Question | undefined = visible[Math.min(index, visible.length - 1)];
  const total = visible.length;
  const progress = phase === 'questions' ? (total ? index / total : 0) : 1;

  // Restore saved progress.
  useEffect(() => {
    if (preview) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved?.answers && typeof saved.answers === 'object') {
        setAnswers(saved.answers);
        setIndex(typeof saved.index === 'number' ? saved.index : 0);
        if (Object.keys(saved.answers).length) setRestored(true);
      }
    } catch {
      /* ignore */
    }
    setReady(true);
  }, [storageKey, preview]);

  useEffect(() => {
    if (preview || !ready || phase === 'done') return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ answers, index }));
    } catch {
      /* storage full / private mode */
    }
  }, [answers, index, phase, storageKey, preview, ready]);

  // Move focus to the new question so keyboard + screen reader users follow along.
  const firstFocus = useRef(true);
  useEffect(() => {
    // Don't steal focus or scroll on page load; only once someone is moving through.
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    const card = cardRef.current;
    const el = card?.querySelector<HTMLElement>('[data-autofocus]') ?? card;
    el?.focus({ preventScroll: true });
    // Keep the new question's heading below the sticky site header (phones especially).
    if (card) {
      const top = card.getBoundingClientRect().top;
      if (top < 110 || top > window.innerHeight * 0.6) {
        window.scrollBy({ top: top - 120, behavior: 'smooth' });
      }
    }
  }, [index, phase]);

  const setAnswer = useCallback((id: string, v: AnswerValue | undefined) => {
    setError(null);
    setServerErrors((e) => {
      if (!e[id]) return e;
      const { [id]: _, ...rest } = e;
      return rest;
    });
    setAnswers((a) => ({ ...a, [id]: v }));
  }, []);

  const next = useCallback(
    (override?: Answers) => {
      if (!current) return;
      const a = override ?? answers;
      const err = validateAnswer(current, a[current.id]);
      if (err) {
        setError(err);
        return;
      }
      setError(null);
      setRestored(false);
      const vis = visibleQuestions(form.questions, a);
      const pos = vis.findIndex((q) => q.id === current.id);
      if (pos >= vis.length - 1) setPhase('review');
      else setIndex(pos + 1);
    },
    [current, answers, form.questions]
  );

  const back = useCallback(() => {
    setError(null);
    if (phase === 'review') {
      setPhase('questions');
      setIndex(Math.max(0, total - 1));
      return;
    }
    setIndex((i) => Math.max(0, i - 1));
  }, [phase, total]);

  function goTo(id: string) {
    const pos = visible.findIndex((q) => q.id === id);
    if (pos >= 0) {
      setIndex(pos);
      setPhase('questions');
    }
  }

  async function submit() {
    // Final client-side pass over every visible question.
    for (const q of visible) {
      const err = validateAnswer(q, answers[q.id]);
      if (err) {
        goTo(q.id);
        setError(err);
        return;
      }
    }
    const payload: Answers = {};
    for (const q of visible) if (isAnswerable(q) && answers[q.id] !== undefined) payload[q.id] = answers[q.id];

    if (preview) {
      setPhase('done');
      setDoneNote('Preview only. Nothing was saved.');
      return;
    }

    setPhase('submitting');
    setError(null);
    try {
      const res = await fetch(`/api/forms/${encodeURIComponent(form.slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: payload,
          company: honeypot.current?.value ?? '',
          version: form.updated_at ?? null,
          returnPath: window.location.pathname,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.reload) {
          setPhase('review');
          setNeedsReload(true);
          setError(data.error);
          return;
        }
        const fe: Record<string, string> = data.fieldErrors ?? {};
        setServerErrors(fe);
        const firstBad = visible.find((q) => fe[q.id]);
        if (firstBad) {
          goTo(firstBad.id);
          setError(fe[firstBad.id]);
        } else {
          setPhase('review');
          setError(data.error || 'Something went wrong. Please try again.');
        }
        return;
      }
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
      if (data.redirect) {
        window.location.href = data.redirect;
        return;
      }
      setDoneNote(data.note ?? null);
      setPhase('done');
    } catch {
      setPhase('review');
      setError('Network error. Your answers are saved here. Please try again.');
    }
  }

  function startOver() {
    setAnswers({});
    setIndex(0);
    setPhase('questions');
    setRestored(false);
    setError(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    onPreviewReset?.();
  }

  // Global-ish key handling, scoped to the card.
  function onKeyDown(e: React.KeyboardEvent) {
    if (phase !== 'questions' || !current) return;
    const target = e.target as HTMLElement;
    const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (e.key === 'Enter') {
      if (current.type === 'long_text' && !(e.metaKey || e.ctrlKey)) return;
      // Enter on a focused option picks it (single choice); on checkboxes it moves on, Space toggles.
      if (target.dataset.noenter !== undefined && current.type !== 'multi') return;
      e.preventDefault();
      next();
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    const key = e.key.toUpperCase();
    if (current.type === 'yes_no' && (key === 'Y' || key === 'N')) {
      e.preventDefault();
      const v = key === 'Y' ? 'yes' : 'no';
      const a = { ...answers, [current.id]: v };
      setAnswer(current.id, v);
      setTimeout(() => next(a), 180);
      return;
    }
    if (current.type === 'single' || current.type === 'multi') {
      const opts = questionOptions(current);
      const i = LETTERS.indexOf(key);
      if (i >= 0 && i < opts.length) {
        e.preventDefault();
        pick(current, opts[i]);
      }
    }
  }

  function pick(q: Question, opt: string) {
    if (q.type === 'multi') {
      const cur = Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : [];
      setAnswer(q.id, cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt]);
      return;
    }
    const a = { ...answers, [q.id]: opt };
    setAnswer(q.id, opt);
    setTimeout(() => next(a), 180); // Typeform-style auto-advance on a single choice
  }

  if (!form.questions.length) {
    return <Shell progress={0}><p className="text-teal-ink/70">This form has no questions yet.</p></Shell>;
  }

  if (phase === 'done') {
    return (
      <Shell progress={1}>
        <div ref={cardRef} tabIndex={-1} className="py-10 text-center outline-none">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold/30 text-2xl text-teal" aria-hidden>
            ✓
          </div>
          <h2 className="mt-5 font-display text-3xl font-bold text-teal">
            {form.settings.thankYouTitle || 'Thanks, we got your response.'}
          </h2>
          {form.settings.thankYouMessage && <p className="mt-3 text-teal-ink/80">{form.settings.thankYouMessage}</p>}
          {doneNote && <p className="mx-auto mt-4 max-w-md rounded-xl bg-mist px-4 py-3 text-sm text-teal-ink">{doneNote}</p>}
          {preview && (
            <button type="button" onClick={startOver} className="mt-6 rounded-full border border-teal/20 px-4 py-2 text-sm font-semibold text-teal">
              Restart preview
            </button>
          )}
        </div>
      </Shell>
    );
  }

  if (phase === 'review' || phase === 'submitting') {
    const answered = visible.filter(isAnswerable);
    return (
      <Shell progress={1}>
        <div ref={cardRef} tabIndex={-1} className="outline-none">
          <p className="text-xs font-bold uppercase tracking-widest text-gold-deep">Almost done</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-teal">Check your answers</h2>
          <dl className="mt-5 max-h-[340px] divide-y divide-teal/10 overflow-y-auto rounded-2xl border border-teal/10 bg-white">
            {answered.map((q) => (
              <div key={q.id} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <dt className="text-teal-ink/60">{q.label}</dt>
                  <dd className={`mt-0.5 break-words font-medium ${serverErrors[q.id] ? 'text-red-700' : 'text-teal-ink'}`}>
                    {displayAnswer(answers[q.id]) || <span className="text-teal-ink/40">Skipped</span>}
                  </dd>
                </div>
                <button type="button" onClick={() => goTo(q.id)} className="shrink-0 text-xs font-semibold text-teal underline underline-offset-2">
                  Edit
                </button>
              </div>
            ))}
          </dl>
          {/* Honeypot: hidden from people, filled by bots. */}
          <input ref={honeypot} name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {error && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{error}</p>}
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={needsReload ? () => window.location.reload() : submit}
              disabled={phase === 'submitting'}
              data-autofocus
              className="rounded-full bg-teal px-6 py-3.5 font-display font-semibold text-white transition-colors hover:bg-teal-ink disabled:opacity-60"
            >
              {phase === 'submitting' ? 'Sending…' : needsReload ? 'Reload form' : form.settings.submitLabel || 'Submit'}
            </button>
            <button type="button" onClick={back} disabled={phase === 'submitting'} className="text-sm font-semibold text-teal-ink/70 hover:text-teal">
              Back
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  if (!current) return null;
  const number = visible.filter(isAnswerable).findIndex((q) => q.id === current.id) + 1;
  const err = error ?? serverErrors[current.id] ?? null;

  return (
    <Shell progress={progress}>
      {restored && (
        <p className="mb-4 rounded-xl bg-mist px-3 py-2 text-xs text-teal-ink/80">
          We kept your earlier answers.{' '}
          <button type="button" onClick={startOver} className="font-semibold text-teal underline">
            Start over
          </button>
        </p>
      )}
      <div
        key={current.id}
        ref={cardRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="animate-[formIn_.25s_ease-out] outline-none"
        role="group"
        aria-labelledby={`q-${current.id}`}
      >
        <h2 id={`q-${current.id}`} className="flex gap-2 font-display text-2xl font-bold leading-snug text-teal sm:text-[1.7rem]">
          {isAnswerable(current) && (
            <span className="mt-1 shrink-0 text-base font-semibold text-gold-deep">
              {number}
              <span aria-hidden>→</span>
            </span>
          )}
          <span>
            {current.label}
            {current.required && isAnswerable(current) && <span className="text-gold-deep" aria-label="required"> *</span>}
          </span>
        </h2>
        {current.help && <p className="mt-2 text-teal-ink/70">{current.help}</p>}

        <div className="mt-6">
          <QuestionInput q={current} value={answers[current.id]} onChange={(v) => setAnswer(current.id, v)} onPick={(o) => pick(current, o)} onEnter={() => next()} />
        </div>

        <div className="mt-2 min-h-[1.5rem]" aria-live="polite">
          {err && <p className="text-sm font-medium text-red-700">{err}</p>}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => next()}
            className="rounded-full bg-teal px-6 py-3 font-display font-semibold text-white transition-colors hover:bg-teal-ink"
          >
            {current.type === 'statement' ? 'Continue' : index >= total - 1 ? 'Review' : 'OK'}
          </button>
          <span className="hidden text-xs text-teal-ink/50 sm:inline">
            {current.type === 'long_text' ? 'Ctrl + Enter ↵' : 'press Enter ↵'}
          </span>
        </div>
      </div>

      <div className="mt-8 flex items-center justify-between border-t border-teal/10 pt-4 text-xs text-teal-ink/60">
        <span>
          {Math.min(index + 1, total)} of {total}
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={back}
            disabled={index === 0}
            aria-label="Previous question"
            className="h-8 w-8 rounded-lg bg-teal/10 font-bold text-teal disabled:opacity-30"
          >
            ↑
          </button>
          <button type="button" onClick={() => next()} aria-label="Next question" className="h-8 w-8 rounded-lg bg-teal/10 font-bold text-teal">
            ↓
          </button>
        </div>
      </div>
    </Shell>
  );
}

function displayAnswer(v: AnswerValue | undefined) {
  const t = answerToText(v);
  if (v === true) return 'Agreed';
  return t.split(OTHER_PREFIX).join('');
}

function Shell({ progress, children }: { progress: number; children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-mist bg-white shadow-sm">
      <div className="h-1.5 bg-mist" aria-hidden>
        <div className="h-full bg-gold transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <div className="min-h-[420px] px-6 py-8 sm:px-10 sm:py-10">{children}</div>
      <style>{`@keyframes formIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

const inputCls =
  'w-full border-0 border-b-2 border-teal/20 bg-transparent px-0 py-2 text-xl text-teal-ink placeholder:text-teal-ink/30 focus:border-teal focus:outline-none focus:ring-0';

function QuestionInput({
  q,
  value,
  onChange,
  onPick,
  onEnter,
}: {
  q: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
  onPick: (opt: string) => void;
  onEnter: () => void;
}) {
  const str = typeof value === 'string' ? value : '';
  switch (q.type) {
    case 'statement':
      return <span data-autofocus tabIndex={-1} />;
    case 'short_text':
    case 'email':
    case 'phone':
    case 'url':
    case 'number':
    case 'date': {
      const type = { short_text: 'text', email: 'email', phone: 'tel', url: 'url', number: 'number', date: 'date' }[q.type];
      const auto: Record<string, string> = { name: 'name', email: 'email', phone: 'tel', homeAddress: 'street-address', birthday: 'bday' };
      return (
        <input
          data-autofocus
          type={type}
          inputMode={q.type === 'number' ? 'decimal' : undefined}
          value={str}
          placeholder={q.placeholder || (q.type === 'date' ? '' : 'Type your answer here…')}
          autoComplete={(q.mapTo && auto[q.mapTo]) || (q.type === 'email' ? 'email' : q.type === 'phone' ? 'tel' : 'off')}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        />
      );
    }
    case 'long_text':
      return (
        <textarea
          data-autofocus
          rows={4}
          value={str}
          placeholder={q.placeholder || 'Type your answer here…'}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputCls} resize-y text-lg`}
        />
      );
    case 'yes_no':
      return (
        <div role="radiogroup" className="grid max-w-sm gap-2">
          {(['yes', 'no'] as const).map((v, i) => (
            <Choice key={v} letter={v === 'yes' ? 'Y' : 'N'} label={v === 'yes' ? 'Yes' : 'No'} selected={value === v} onClick={() => onPick(v)} autoFocus={i === 0} role="radio" />
          ))}
        </div>
      );
    case 'consent':
      return (
        <button
          type="button"
          data-autofocus
          role="checkbox"
          aria-checked={value === true}
          onClick={() => onChange(value === true ? undefined : true)}
          className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors ${
            value === true ? 'border-teal bg-teal/5' : 'border-teal/20 hover:border-teal/50'
          }`}
        >
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${value === true ? 'border-teal bg-teal text-white' : 'border-teal/40'}`} aria-hidden>
            {value === true ? '✓' : ''}
          </span>
          <span className="font-medium text-teal-ink">I agree</span>
        </button>
      );
    case 'single':
    case 'multi':
      return <ChoiceList q={q} value={value} onChange={onChange} onPick={onPick} onEnter={onEnter} />;
    case 'dropdown':
      return <SearchSelect q={q} value={str} onChange={onChange} onEnter={onEnter} />;
    default:
      return null;
  }
}

function Choice({
  letter,
  label,
  selected,
  onClick,
  autoFocus,
  role,
}: {
  letter: string;
  label: string;
  selected: boolean;
  onClick: () => void;
  autoFocus?: boolean;
  role: 'radio' | 'checkbox';
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      data-autofocus={autoFocus ? '' : undefined}
      data-noenter
      onClick={onClick}
      className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition-colors ${
        selected ? 'border-teal bg-teal/5' : 'border-teal/15 bg-white hover:border-teal/40'
      }`}
    >
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${selected ? 'border-teal bg-teal text-white' : 'border-teal/30 text-teal'}`}>
        {letter}
      </span>
      <span className="font-medium text-teal-ink">{label}</span>
      {selected && <span className="ml-auto text-teal" aria-hidden>✓</span>}
    </button>
  );
}

function ChoiceList({
  q,
  value,
  onChange,
  onPick,
  onEnter,
}: {
  q: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
  onPick: (opt: string) => void;
  onEnter: () => void;
}) {
  const opts = questionOptions(q);
  const multi = q.type === 'multi';
  const selected: string[] = multi ? (Array.isArray(value) ? value : []) : typeof value === 'string' ? [value] : [];
  const otherVal = selected.find((s) => s.startsWith(OTHER_PREFIX));
  const [otherOpen, setOtherOpen] = useState(!!otherVal);
  const otherText = otherVal ? otherVal.slice(OTHER_PREFIX.length) : '';

  function setOther(text: string) {
    const rest = selected.filter((s) => !s.startsWith(OTHER_PREFIX));
    const v = text ? `${OTHER_PREFIX}${text}` : null;
    if (multi) onChange(v ? [...rest, v] : rest);
    else onChange(v ?? undefined);
  }

  return (
    <div role={multi ? 'group' : 'radiogroup'} className="grid max-w-md gap-2">
      {multi && <p className="-mt-3 mb-1 text-xs text-teal-ink/60">Choose as many as you like</p>}
      {opts.map((o, i) => (
        <Choice
          key={o}
          letter={LETTERS[i] ?? '•'}
          label={o}
          selected={selected.includes(o)}
          onClick={() => {
            if (!multi) setOtherOpen(false);
            onPick(o);
          }}
          autoFocus={i === 0}
          role={multi ? 'checkbox' : 'radio'}
        />
      ))}
      {q.allowOther &&
        (otherOpen ? (
          <input
            autoFocus
            value={otherText}
            placeholder="Type your answer…"
            onChange={(e) => setOther(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                onEnter();
              }
            }}
            className="rounded-xl border-2 border-teal bg-white px-3 py-2.5 font-medium text-teal-ink focus:outline-none"
          />
        ) : (
          <button
            type="button"
            data-noenter
            onClick={() => {
              setOtherOpen(true);
              if (!multi) onChange(undefined);
            }}
            className="rounded-xl border-2 border-dashed border-teal/25 px-3 py-2.5 text-left font-medium text-teal-ink/70 hover:border-teal/50"
          >
            Other…
          </button>
        ))}
    </div>
  );
}

// Type-to-filter dropdown, for long lists like schools and majors.
function SearchSelect({
  q,
  value,
  onChange,
  onEnter,
}: {
  q: Question;
  value: string;
  onChange: (v: AnswerValue | undefined) => void;
  onEnter: () => void;
}) {
  const opts = questionOptions(q);
  const isOther = value.startsWith(OTHER_PREFIX);
  const [query, setQuery] = useState(isOther ? value.slice(OTHER_PREFIX.length) : value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `list-${q.id}`;

  const matches = useMemo(() => {
    const s = query.trim().toLowerCase();
    if (!s || opts.includes(query)) return opts;
    return opts.filter((o) => o.toLowerCase().includes(s));
  }, [query, opts]);

  const showOther = q.allowOther && query.trim() && !opts.some((o) => o.toLowerCase() === query.trim().toLowerCase());

  function choose(v: string) {
    onChange(v);
    setQuery(v.startsWith(OTHER_PREFIX) ? v.slice(OTHER_PREFIX.length) : v);
    setOpen(false);
  }

  const items = [...matches.slice(0, 50).map((m) => ({ v: m, label: m })), ...(showOther ? [{ v: `${OTHER_PREFIX}${query.trim()}`, label: `Use "${query.trim()}"` }] : [])];

  return (
    <div className="relative max-w-lg">
      <input
        data-autofocus
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        value={query}
        placeholder={q.placeholder || 'Type or select an option'}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
          if (value) onChange(undefined);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (open && items[active] && !value) choose(items[active].v);
            else onEnter();
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className={inputCls}
      />
      {open && items.length > 0 && (
        <ul id={listId} role="listbox" className="mt-2 max-h-56 w-full overflow-y-auto rounded-xl border border-teal/15 bg-white py-1 shadow-lg">
          {items.map((it, i) => (
            <li
              key={it.v}
              role="option"
              aria-selected={value === it.v}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(it.v);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-4 py-2 text-teal-ink ${i === active ? 'bg-mist' : ''} ${value === it.v ? 'font-semibold' : ''}`}
            >
              {it.label}
            </li>
          ))}
        </ul>
      )}
      {!value && query && !open && <p className="mt-2 text-xs text-teal-ink/60">Pick an option from the list{q.allowOther ? ' or use what you typed' : ''}.</p>}
    </div>
  );
}
