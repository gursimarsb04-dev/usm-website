'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

/** Shown on /ssas/[slug] when the signed-in user leads this chapter. */
export default function ChapterEditBar({ slug }: { slug: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ssa/page-update-request')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.leaderOf === slug) setShow(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!show) return null;
  return (
    <div className="sticky top-0 z-40 border-b border-teal/10 bg-teal text-white">
      <div className="mx-auto flex max-w-wrap flex-wrap items-center justify-between gap-3 px-5 py-2 text-sm">
        <p className="font-semibold">You lead this chapter</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/portal/chapter/my-page" className="rounded-full bg-gold px-3 py-1 text-xs font-semibold text-teal-ink">
            Edit page
          </Link>
          <Link href="/portal/chapter/events" className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold">
            Events
          </Link>
          <Link href="/portal/chapter" className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold">
            Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
