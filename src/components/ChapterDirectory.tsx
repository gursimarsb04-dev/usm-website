'use client';
// /ssas directory: region filter + name search drive both the map pins and the
// list. Only confirmed 2025-26 chapters are passed in, with public fields only.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import SSAMap from '@/components/SSAMap';
import { ArrowRight, SearchIcon } from '@/components/icons';
import type { SSA } from '@/lib/types';

export type DirectoryChapter = SSA & { region: string; label: string };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export default function ChapterDirectory({ chapters, regions }: { chapters: DirectoryChapter[]; regions: string[] }) {
  const [region, setRegion] = useState('All');
  const [q, setQ] = useState('');

  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return chapters.filter((c) => {
      if (region !== 'All' && c.region !== region) return false;
      const hay = norm(`${c.label} ${c.name} ${c.school ?? ''} ${c.city ?? ''} ${c.state ?? ''}`);
      return words.every((w) => hay.includes(w));
    });
  }, [chapters, region, q]);

  const count = (r: string) => (r === 'All' ? chapters.length : chapters.filter((c) => c.region === r).length);

  return (
    <>
      <div className="mt-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div role="group" aria-label="Filter by region" className="flex gap-2 overflow-x-auto pb-1 md:flex-wrap">
          {['All', ...regions].map((r) => {
            const on = r === region;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={on}
                onClick={() => setRegion(r)}
                className={`min-h-[44px] flex-none rounded-btn border px-4 py-2 font-display text-sm font-semibold transition-colors ${
                  on ? 'border-navy bg-navy text-white' : 'border-rule-warm bg-white text-ink hover:border-navy'
                }`}
              >
                {r} <span className={`tabular ml-1 ${on ? 'text-muted-on-navy' : 'text-muted'}`}>{count(r)}</span>
              </button>
            );
          })}
        </div>
        <div className="relative md:w-80">
          <label htmlFor="dir-q" className="sr-only">Filter chapters by name or city</label>
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            id="dir-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by name or city"
            className="w-full rounded-btn border border-rule-warm bg-white py-3 pl-10 pr-4 text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-panel border border-rule">
        <SSAMap ssas={shown} />
      </div>

      <h2 className="mt-14 font-display text-2xl font-bold text-navy" aria-live="polite">
        {shown.length === chapters.length ? 'All confirmed chapters' : `${shown.length} of ${chapters.length} chapters`}
      </h2>
      {shown.length > 0 ? (
        <ul className="mt-5 grid border-t border-ink sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">
          {shown.map((s) => (
            <li key={s.id}>
              <Link href={`/ssas/${s.slug}`} className="group flex items-start justify-between gap-4 border-b border-rule py-4">
                <span>
                  <span className="block font-display font-semibold text-ink group-hover:text-brand">{s.name}</span>
                  <span className="block text-sm text-muted">
                    {s.school}
                    {s.city ? ` · ${s.city}` : ''}
                  </span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 flex-none text-brand" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-muted">
          No confirmed chapter matches. Your campus may still have an SSA that isn’t on the map yet, or you can{' '}
          <Link href="/start-an-ssa" className="font-semibold text-brand hover:text-brand-hover">start one</Link>.
        </p>
      )}
    </>
  );
}
