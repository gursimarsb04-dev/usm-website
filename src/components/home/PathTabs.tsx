'use client';
// "Pick your path" (DESIGN.md §5). WAI-ARIA tabs with arrow-key navigation.
// The "I run an SSA" tab is the SSA Hub preview. USM is a resource: every
// option is self-serve and none asks a chapter to report anything.
import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import { buttonClass } from '@/components/Button';

type PathLink = { title: string; note: string; href: string };
type Path = { key: string; label: string; title: string; blurb: string; cta: { label: string; href: string }; links: PathLink[] };

export default function PathTabs({ paths }: { paths: Path[] }) {
  const [sel, setSel] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const p = paths[sel];

  function onKey(e: React.KeyboardEvent, i: number) {
    let n = i;
    if (e.key === 'ArrowRight') n = (i + 1) % paths.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + paths.length) % paths.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = paths.length - 1;
    else return;
    e.preventDefault();
    setSel(n);
    refs.current[n]?.focus();
  }

  const Ext = (href: string) => /^https?:/.test(href);

  return (
    <>
      <div role="tablist" aria-label="Who you are" className="mt-7 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        {paths.map((t, i) => {
          const on = i === sel;
          return (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`path-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="path-panel"
              tabIndex={on ? 0 : -1}
              onClick={() => setSel(i)}
              onKeyDown={(e) => onKey(e, i)}
              className={`min-h-[44px] flex-none rounded-btn border px-5 py-2.5 font-display text-[15px] font-semibold transition-colors ${
                on ? 'border-navy bg-navy text-white' : 'border-rule-warm bg-white text-ink hover:border-navy'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        id="path-panel"
        role="tabpanel"
        aria-labelledby={`path-tab-${p.key}`}
        tabIndex={0}
        className="mt-4 grid gap-2 rounded-panel bg-stone p-6 md:grid-cols-[1fr_2fr] md:gap-10 md:p-8"
      >
        <div>
          <h3 className="font-display text-2xl font-semibold text-navy">{p.title}</h3>
          <p className="mb-5 mt-2.5 leading-relaxed text-muted">{p.blurb}</p>
          <Link
            href={p.cta.href}
            data-track="path_cta_click"
            data-event-name={p.key}
            {...(Ext(p.cta.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className={buttonClass('navy')}
          >
            {p.cta.label}
            <ArrowRight />
          </Link>
        </div>
        <ul className="grid content-start gap-x-8 md:grid-cols-2">
          {p.links.map((l) => (
            <li key={l.title}>
              <Link
                href={l.href}
                {...(Ext(l.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="group flex items-start justify-between gap-4 border-b border-rule-warm py-4 text-ink"
              >
                <span>
                  <b className="font-display text-[17px] font-semibold group-hover:text-brand">{l.title}</b>
                  <small className="mt-1 block text-sm text-muted">{l.note}</small>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 flex-none text-brand" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
