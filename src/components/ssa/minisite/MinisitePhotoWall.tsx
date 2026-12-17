import Link from 'next/link';
import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import type { Wrapped } from '@/lib/types';

export default function MinisitePhotoWall({
  chapter: c,
  photos,
  wrapped,
}: {
  chapter: Chapter;
  photos: { id: string; url: string; caption?: string }[];
  wrapped: Wrapped | null;
}) {
  if (!photos.length && !wrapped) return null;

  return (
    <section className="bg-sc-primary/[0.04] py-14 lg:py-20">
      <div className="mx-auto max-w-wrap px-5 sm:px-8">
        <FadeUp>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">The year so far</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">Photo wall</h2>
        </FadeUp>
        {photos.length ? (
          <div className="mt-8 columns-2 gap-3 sm:columns-3 lg:columns-4 [&>*]:mb-3">
            {photos.slice(0, 8).map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.id} src={p.url} alt={p.caption || c.displayName} className="w-full break-inside-avoid rounded-2xl object-cover" />
            ))}
          </div>
        ) : null}
        {wrapped ? (
          <Link
            href={`/ssas/${c.slug}/wrapped`}
            className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-sc-primary px-6 py-5 text-sc-on-primary transition-transform hover:-translate-y-0.5"
          >
            <span>
              <span className="block text-xs uppercase tracking-widest text-sc-secondary">{wrapped.school_year} Wrapped</span>
              <span className="mt-1 block font-display text-xl font-bold">See the year in numbers</span>
            </span>
            <span aria-hidden className="text-2xl text-sc-secondary">→</span>
          </Link>
        ) : null}
      </div>
    </section>
  );
}
