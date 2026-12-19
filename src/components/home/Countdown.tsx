'use client';
// Live countdown to the next flagship (DESIGN.md §5). `tiles` is the D/H/M row
// in the flagship block; `badge` is the round hero badge. Both render the
// server's numbers first, then tick every 30s on the client. Once the event
// starts the badge disappears and the tiles read zero.
import { useEffect, useState } from 'react';

function parts(target: number, now: number) {
  const ms = Math.max(0, target - now);
  return {
    live: ms > 0,
    d: Math.floor(ms / 86_400_000),
    h: Math.floor(ms / 3_600_000) % 24,
    m: Math.floor(ms / 60_000) % 60,
  };
}

function useNow(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function CountdownTiles({ startsAt, serverNow, title }: { startsAt: string; serverNow: number; title: string }) {
  const { d, h, m } = parts(Date.parse(startsAt), useNow(serverNow));
  const tiles: [string, string][] = [[String(d), 'Days'], [pad(h), 'Hrs'], [pad(m), 'Min']];
  return (
    <div role="timer" aria-label={`${d} days, ${h} hours, ${m} minutes until ${title}`} className="flex gap-2 font-display">
      {tiles.map(([v, lab]) => (
        <div key={lab} aria-hidden className="w-[72px] rounded-btn bg-navy py-3 text-center text-white sm:w-[84px]">
          <b className="tabular block text-[32px] font-semibold leading-tight">{v}</b>
          <span className="text-[11px] uppercase tracking-[0.12em] text-muted-on-navy">{lab}</span>
        </div>
      ))}
    </div>
  );
}

export function CountdownBadge({ startsAt, serverNow, shortName, href }: { startsAt: string; serverNow: number; shortName: string; href: string }) {
  const { live, d } = parts(Date.parse(startsAt), useNow(serverNow));
  if (!live) return null;
  const word = d === 1 ? 'day' : 'days';
  return (
    <a
      href={href}
      aria-label={`${d} ${word} to ${shortName}. See details.`}
      className="absolute -bottom-5 right-[-6px] flex h-[92px] w-[92px] flex-col items-center justify-center rounded-full bg-accent text-center font-display text-navy shadow-[0_10px_24px_rgba(0,0,0,.3)] transition-transform duration-200 ease-out hover:scale-105 hover:text-navy md:bottom-11 md:left-[44%] md:right-auto md:h-[108px] md:w-[108px] motion-reduce:transition-none"
    >
      <b className="tabular text-[28px] font-extrabold leading-none md:text-[34px]">{d}</b>
      <span className="text-[11px] font-semibold leading-tight">
        {word} to
        <br />
        {shortName}
      </span>
    </a>
  );
}
