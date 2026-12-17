'use client';
import { useEffect, useRef, useState } from 'react';
import { api, cardCls, inputCls, primaryBtn } from '@/components/ssa/ui';

type Msg = { id: string; message: string; response: string | null; status: string; created_at: string; stub_reply?: string };

const QUEUED_NOTE = 'Saved for the USM team. Live AI replies are not switched on yet, so a person will follow up.';

export default function AIPage() {
  const [messages, setMessages] = useState<Msg[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Msg[]>('/api/ssa/ai-messages').then((r) => (r.ok ? setMessages(r.data) : (setMessages([]), setErr(r.error))));
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setErr(null);
    const r = await api<Msg>('/api/ssa/ai-messages', { method: 'POST', body: JSON.stringify({ message: text }) });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setMessages((prev) => [...(prev ?? []), r.data]);
    setText('');
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl font-bold text-teal">Message USM AI</h1>
      <p className="mt-1 text-teal-ink/70">
        Ask a question or leave a note for the USM team. Live AI answers are not switched on yet, so messages are saved and a person follows up.
      </p>
      <div className={`${cardCls} mt-6`}>
        <div className="max-h-[420px] min-h-[200px] space-y-3 overflow-y-auto pr-1" aria-live="polite">
          {messages === null && <p className="text-teal-soft">Loading…</p>}
          {messages?.length === 0 && <p className="text-sm text-teal-ink/60">No messages yet. Say hello below.</p>}
          {messages?.map((m) => (
            <div key={m.id} className="space-y-2">
              <div className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-line rounded-2xl bg-teal px-4 py-3 text-sm text-white">{m.message}</div>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[85%] whitespace-pre-line rounded-2xl bg-mist px-4 py-3 text-sm text-teal-ink">
                  {m.response ?? m.stub_reply ?? QUEUED_NOTE}
                </div>
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={send} className="mt-4 space-y-3 border-t border-teal/10 pt-4">
          <label htmlFor="ai-msg" className="sr-only">Your message</label>
          <textarea id="ai-msg" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="Type your message…" />
          <div className="flex items-center gap-4">
            <button disabled={busy || !text.trim()} className={primaryBtn}>{busy ? 'Sending…' : 'Send'}</button>
            {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
          </div>
        </form>
      </div>
    </div>
  );
}
