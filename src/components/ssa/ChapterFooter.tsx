import Link from 'next/link';
import type { Chapter } from '@/lib/chapters';
import { mainOriginForChapterRequest, usmHref } from '@/lib/chapter-request';

export default function ChapterFooter({
  chapter: c,
  nearby,
}: {
  chapter: Chapter;
  nearby: Chapter[];
}) {
  const mainOrigin = mainOriginForChapterRequest();

  return (
    <footer className="border-t border-teal/10 bg-white/50 px-5 py-8">
      <div className="mx-auto max-w-lg text-center">
        <p className="text-sm text-teal-ink/70">
          {c.displayName} is an independent student organization at {c.school}.
        </p>
        <p className="mt-2">
          <Link
            href={usmHref('/', mainOrigin)}
            className="text-sm font-semibold text-teal underline decoration-gold underline-offset-4 hover:text-gold-deep"
          >
            Part of United Sikh Movement
          </Link>
        </p>

        {nearby.length > 0 ? (
          <details className="mt-5 text-left">
            <summary className="cursor-pointer list-none text-center text-xs font-semibold uppercase tracking-widest text-teal-soft hover:text-teal [&::-webkit-details-marker]:hidden">
              Nearby SSAs
            </summary>
            <ul className="mt-3 space-y-1.5">
              {nearby.map((n) => (
                <li key={n.slug}>
                  <Link
                    href={usmHref(`/ssas/${n.slug}`, mainOrigin)}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-mist"
                  >
                    <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal text-[10px] font-bold text-gold">
                      {n.initials}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-teal-ink">{n.displayName}</span>
                      <span className="block truncate text-xs text-teal-soft">{n.school}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-2 text-center">
              <Link href={usmHref('/ssas', mainOrigin)} className="text-xs font-semibold text-teal hover:text-gold-deep">
                See the full map →
              </Link>
            </div>
          </details>
        ) : null}

        {!c.claimed ? (
          <p className="mt-6 text-xs text-teal-soft/80">
            <Link
              href={usmHref(`/login?chapter=${encodeURIComponent(c.slug)}`, mainOrigin)}
              className="underline underline-offset-2 hover:text-teal"
            >
              Are you an SSA officer? Claim this page
            </Link>
          </p>
        ) : (
          <p className="mt-6 text-xs text-teal-soft/80">
            <Link
              href={usmHref('/portal/chapter/my-page', mainOrigin)}
              className="underline underline-offset-2 hover:text-teal"
            >
              Officer? Edit this page
            </Link>
          </p>
        )}
      </div>
    </footer>
  );
}
