// Chapter band (DESIGN.md §5): a fixed label plus a scrolling list of the
// chapters confirmed for 2025-26, each linking to its chapter page. Pauses on
// hover and keyboard focus, and stops for reduced motion (globals.css .marquee).
// The second copy exists only for the seamless loop, so it is hidden from
// assistive tech and the tab order.
import Link from 'next/link';
import { CONFIRMED_CHAPTERS, getConfirmedChapters } from '@/lib/confirmed-chapters';
import { chapterShareUrl } from '@/lib/subdomain';

export default async function ChapterMarquee() {
  const rows = await getConfirmedChapters();
  const present = new Set(rows.map((r) => r.slug));
  const chapters = CONFIRMED_CHAPTERS.filter((c) => present.has(c.slug)).map((c) => ({
    ...c,
    href: chapterShareUrl({ slug: c.slug }),
  }));

  const List = ({ hidden = false }: { hidden?: boolean }) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {chapters.map((c) => (
        <li key={c.slug} className="flex items-center">
          <a
            href={c.href}
            tabIndex={hidden ? -1 : undefined}
            className="whitespace-nowrap py-4 font-display text-[15px] font-semibold text-white hover:text-accent hover:underline"
          >
            {c.label}
          </a>
          <span aria-hidden className="mx-5 inline-block h-1.5 w-1.5 rotate-45 bg-accent" />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="group flex items-center overflow-hidden bg-navy-deep text-white">
      <div className="relative z-10 shrink-0 bg-navy-deep px-6 py-4 font-display text-sm font-semibold shadow-[16px_0_16px_#06192C]">
        <span className="hidden sm:inline">{chapters.length} confirmed chapters </span>
        <Link href="/ssas" className="text-accent underline underline-offset-4 sm:ml-2">
          See the map
        </Link>
      </div>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="marquee flex w-max group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]">
          <List />
          <List hidden />
        </div>
      </div>
    </div>
  );
}
