'use client';
// Ask USM: the same chat as /portal/ask, in a panel on every staff page. The panel sits next to the
// page (not a modal), so people can keep reading or approving while they ask. The conversation
// survives moving between pages.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AgentChat from './AgentChat';
import type { PageContext } from '@/lib/agent-chat';

type Ask = { open: boolean; setOpen: (v: boolean) => void; context: PageContext | null; setContext: (c: PageContext | null) => void };
const AskContext = createContext<Ask | null>(null);

export function AskProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<PageContext | null>(null);
  const value = useMemo(() => ({ open, setOpen, context, setContext }), [open, context]);
  return <AskContext.Provider value={value}>{children}</AskContext.Provider>;
}

/** A page renders this to tell Ask USM what it is showing. Cleared when the page goes away. */
export function AskPageContext({ label, text }: PageContext) {
  const setContext = useContext(AskContext)?.setContext;
  useEffect(() => {
    setContext?.({ label, text });
    return () => setContext?.(null);
  }, [setContext, label, text]);
  return null;
}

/** On wide screens the page moves over so the panel never covers it. */
export function AskRoom({ children }: { children: React.ReactNode }) {
  const ask = useContext(AskContext);
  const open = usePathname() !== '/portal/ask' && ask?.open;
  return <div className={open ? 'lg:mr-[26rem]' : ''}>{children}</div>;
}

export function AskButton() {
  const ask = useContext(AskContext);
  const pathname = usePathname();
  if (!ask || pathname === '/portal/ask') return null;
  return (
    <button type="button" id="ask-usm-button" aria-expanded={ask.open} aria-controls="ask-usm-panel" onClick={() => ask.setOpen(!ask.open)}
      className="rounded-btn bg-gold px-3 py-1.5 text-xs font-semibold text-teal-ink hover:bg-accent-hover">
      Ask USM
    </button>
  );
}

export function AskPanel() {
  const ask = useContext(AskContext);
  const pathname = usePathname() || '/portal';
  const ref = useRef<HTMLElement>(null);
  const [used, setUsed] = useState(false);
  const open = !!ask?.open && pathname !== '/portal/ask';
  const setOpen = ask?.setOpen;

  useEffect(() => {
    if (!open) return;
    setUsed(true);
    const t = setTimeout(() => ref.current?.querySelector('textarea')?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen?.(false);
      document.getElementById('ask-usm-button')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [open, setOpen]);

  if (!ask || (!open && !used)) return null;
  return (
    <aside ref={ref} id="ask-usm-panel" aria-label="Ask USM" hidden={!open}
      className={`fixed inset-y-0 right-0 z-[95] w-full flex-col border-l border-rule bg-white shadow-[0_18px_40px_rgba(6,25,44,.25)] sm:w-[26rem] ${open ? 'flex' : 'hidden'}`}>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-rule px-4 py-3">
        <h2 className="font-display text-lg font-bold text-teal">Ask USM</h2>
        <span className="flex items-center gap-3 text-xs">
          <Link href={`/portal/ask?from=${encodeURIComponent(pathname)}`} className="font-semibold text-brand hover:underline">Full page</Link>
          <button type="button" onClick={() => { ask.setOpen(false); document.getElementById('ask-usm-button')?.focus(); }}
            className="min-h-[36px] rounded-btn border border-teal/20 px-3 font-semibold text-teal hover:bg-mist">
            Close
          </button>
        </span>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <AgentChat page={pathname} context={ask.context} />
      </div>
    </aside>
  );
}
