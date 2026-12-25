'use client';
import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { OFF_REASON, plainFromMrkdwn, type AskMode, type PageContext } from '@/lib/agent-chat';

type Turn = { role: 'you' | 'agent'; text: string; approvals?: number; dashboards?: string[]; note?: string };

export default function AgentChat({
  page, context = null, initialMode = 'ask',
}: { page: string | null; context?: PageContext | null; initialMode?: AskMode }) {
  const inputId = useId();
  const [useContext, setUseContext] = useState(true);
  const conversation = useMemo(() => Math.random().toString(36).slice(2, 12) + Date.now().toString(36), []);
  const [mode, setMode] = useState<AskMode>(initialMode);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async (text: string) => {
    setBusy(true);
    setErr(null);
    setTurns((t) => [...t, { role: 'you', text: mode === 'notes' ? `Meeting notes (${text.length.toLocaleString('en-US')} characters)` : text }]);
    const res = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: text, mode, conversation, page, context: useContext ? context?.text : undefined }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) {
      setErr(j.error || 'Could not reach the agent.');
      return;
    }
    if (j.off) {
      setTurns((t) => [...t, { role: 'agent', text: OFF_REASON[j.reason] ?? OFF_REASON.not_managed, note: 'off' }]);
      return;
    }
    const text2 = j.text ? plainFromMrkdwn(j.text) : j.status === 'timeout' ? 'That took too long. Try a narrower question.' : 'No answer came back. Try again.';
    setTurns((t) => [...t, { role: 'agent', text: text2, approvals: j.approvals, dashboards: j.dashboards }]);
    if (mode === 'notes') setMode('ask');
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="tablist" aria-label="Mode">
        {(['ask', 'notes'] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-btn px-3 py-1.5 text-xs font-semibold ${mode === m ? 'bg-teal text-white' : 'bg-mist text-teal'}`}>
            {m === 'ask' ? 'Ask a question' : 'Meeting notes → tasks'}
          </button>
        ))}
      </div>

      {turns.length > 0 && (
        <ol className="space-y-3" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className={`rounded-panel border p-4 text-sm ${t.role === 'you' ? 'border-teal/10 bg-mist/50' : 'border-teal/10 bg-white'}`}>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-teal-soft">{t.role === 'you' ? 'You' : 'USM agent'}</p>
              <p className="whitespace-pre-wrap text-teal-ink">{t.text}</p>
              {!!t.dashboards?.length && (
                <p className="mt-2 text-xs">
                  {t.dashboards.map((d) => <Link key={d} href={`/portal/d/${d}?preview=1`} className="mr-3 font-semibold text-teal underline">Preview {d}</Link>)}
                </p>
              )}
              {!!t.approvals && (
                <p className="mt-2 text-xs text-teal-soft">
                  {t.approvals} proposed change{t.approvals === 1 ? '' : 's'} waiting in <Link href="/portal/review" className="font-semibold underline">Review</Link>. Nothing changes until a director approves.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <form className="space-y-2" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const text = String(fd.get('q') ?? '').trim();
        if (!text || busy) return;
        e.currentTarget.reset();
        send(text);
      }}>
        <label htmlFor={inputId} className="sr-only">{mode === 'notes' ? 'Meeting notes' : 'Question'}</label>
        <textarea id={inputId} name="q" rows={mode === 'notes' ? 10 : 3} maxLength={mode === 'notes' ? 12000 : 4000}
          placeholder={mode === 'notes' ? 'Paste the notes. The agent proposes the action items as tasks; a director approves them in Review.' : 'e.g. Which chapters have had no contact in 90 days?'}
          className="w-full rounded-xl border border-teal/20 bg-white p-3 text-sm" />
        {context && mode === 'ask' && (
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={useContext} onChange={(e) => setUseContext(e.target.checked)} />
            Include what is on this page: {context.label}
          </label>
        )}
        <div className="flex items-center gap-3">
          <button disabled={busy} className="rounded-btn bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? 'Working… (up to 2 minutes)' : mode === 'notes' ? 'Propose tasks' : 'Ask'}
          </button>
          {err && <span className="text-xs text-red-700">{err}</span>}
        </div>
      </form>
      <p className="text-xs text-muted">The agent sees only what you can see in the portal, cites where numbers come from, and can only propose changes.</p>
    </div>
  );
}
