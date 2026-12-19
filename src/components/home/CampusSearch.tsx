'use client';
// Hero campus search (DESIGN.md §5). Autocomplete over the confirmed chapters
// only, using public fields (name, school, city). Picking one opens that
// chapter's page; no match offers "Start one". ARIA 1.2 combobox pattern.
import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { SearchIcon } from '@/components/icons';
import { track } from '@/lib/track';

export type CampusOption = { slug: string; label: string; school: string; city: string; href: string };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ');

export default function CampusSearch({ options }: { options: CampusOption[] }) {
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [missed, setMissed] = useState(false);

  const matches = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    return options
      .filter((o) => {
        const hay = norm(`${o.label} ${o.school} ${o.city}`);
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 6);
  }, [q, options]);

  function go(o: CampusOption) {
    track('campus_search', { result: o.slug });
    window.location.href = o.href;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const pick = matches[active] ?? matches[0];
    if (pick) return go(pick);
    track('campus_search', { result: 'none' });
    setMissed(true);
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  const listId = `${id}-list`;
  const showList = open && matches.length > 0;

  return (
    <form role="search" onSubmit={submit} className="mt-8 max-w-[520px]">
      <label htmlFor={`${id}-input`} className="mb-2.5 block font-display text-sm font-semibold text-white">
        Find the SSA on your campus
      </label>
      <div className="relative">
        <div className="flex rounded-btn bg-white p-1.5 focus-within:shadow-[0_0_0_2px_theme(colors.accent.DEFAULT)]">
          <input
            id={`${id}-input`}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
            autoComplete="off"
            placeholder="e.g. UC Davis or Rutgers"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setActive(-1);
              setMissed(false);
            }}
            onKeyDown={onKey}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            className="min-w-0 flex-1 bg-transparent px-3 py-3 text-base text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-btn bg-brand px-5 py-3 font-display text-[15px] font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            <SearchIcon />
            Search
          </button>
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching chapters"
          hidden={!showList}
          className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-panel bg-white py-1 shadow-lg ring-1 ring-rule"
        >
          {matches.map((o, i) => (
            <li
              key={o.slug}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-4 py-2.5 text-ink ${i === active ? 'bg-brand-tint' : ''}`}
            >
              <span className="font-display font-semibold">{o.label}</span>
              <span className="block text-sm text-muted">{o.school} · {o.city}</span>
            </li>
          ))}
        </ul>
      </div>
      <p role="status" className="mt-3 min-h-[1.5rem] text-[15px] text-muted-on-navy">
        {missed && (
          <>
            No confirmed chapter matches “{q}”. See all on the{' '}
            <Link href="/ssas" className="font-bold text-white underline underline-offset-4">map</Link>, or{' '}
            <Link href="/start-an-ssa" className="font-bold text-white underline underline-offset-4">start one</Link>.
          </>
        )}
      </p>
    </form>
  );
}
