import Link from 'next/link';
import { mainOriginForChapterRequest, usmHref } from '@/lib/chapter-request';

/** Minimal chrome for standalone chapter link-in-bio pages — no main USM nav/footer. */
export default function ChapterLayout({ children }: { children: React.ReactNode }) {
  const mainOrigin = mainOriginForChapterRequest();

  return (
    <div className="group/chapter flex min-h-screen flex-col bg-sand">
      <header className="border-b border-rule bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 py-2.5 group-has-[[data-minisite]]/chapter:max-w-wrap sm:group-has-[[data-minisite]]/chapter:px-8">
          <Link
            href={usmHref('/', mainOrigin)}
            className="font-display text-sm font-semibold text-navy transition-colors hover:text-brand"
          >
            United Sikh Movement
          </Link>
          <Link
            href={usmHref('/ssas', mainOrigin)}
            className="text-sm font-semibold text-brand transition-colors hover:text-brand-hover"
          >
            Find an SSA
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
