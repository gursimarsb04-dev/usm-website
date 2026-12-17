'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

type Mode = 'leader' | 'director' | null;

/** Shown on /ssas/[slug] when a signed-in leader of this chapter (or a director) views it. */
export default function ChapterEditBar({
  slug,
  mainOrigin = null,
}: {
  slug: string;
  /** When set (chapter subdomain), portal links escape to the main USM origin. */
  mainOrigin?: string | null;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const href = (path: string) => (mainOrigin ? `${mainOrigin}${path}` : path);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ssa/page-update-request')
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.leaderOf === slug) setMode('leader');
        else if (data?.isDirector) setMode('director');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!mode) return null;
  return (
    <div className="sticky top-0 z-40 border-b border-teal/10 bg-teal text-white">
      <div className="mx-auto flex max-w-lg flex-wrap items-center justify-between gap-3 px-5 py-2 text-sm">
        <p className="font-semibold">{mode === 'leader' ? 'You lead this chapter' : 'Director view'}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={href('/portal/chapter/my-page')} className="rounded-full bg-gold px-3 py-1 text-xs font-semibold text-teal-ink">
            Edit page
          </Link>
          <Link href={href('/portal/chapter/events')} className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold">
            Events
          </Link>
          <Link
            href={href(mode === 'director' ? '/portal/chapters' : '/portal/chapter')}
            className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold"
          >
            Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
