import Link from 'next/link';
import { mainOriginForChapterRequest, usmHref } from '@/lib/chapter-request';

/** Minimal chrome for standalone chapter link-in-bio pages — no main USM nav/footer. */
export default function ChapterLayout({ children }: { children: React.ReactNode }) {
  const mainOrigin = mainOriginForChapterRequest();

  return (
    <div className="group/chapter flex min-h-screen flex-col bg-sand">
      <header className="border-b border-teal/10 bg-white/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 py-2.5 group-has-[[data-minisite]]/chapter:max-w-wrap sm:group-has-[[data-minisite]]/chapter:px-8">
          <Link
            href={usmHref('/', mainOrigin)}
            className="font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-teal/70 transition-colors hover:text-teal"
          >
            United Sikh Movement
          </Link>
          <Link
            href={usmHref('/ssas', mainOrigin)}
            className="text-xs font-semibold text-teal-soft transition-colors hover:text-teal"
          >
            Find an SSA
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
