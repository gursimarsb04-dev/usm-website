import Link from 'next/link';
import type { Chapter } from '@/lib/chapters';
import type { Wrapped } from '@/lib/types';

export default function ChapterPhotos({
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
    <section>
      {photos.length > 0 ? (
        <>
          <h2 className="font-display text-xl font-bold text-teal">Our year so far</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.slice(0, 6).map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={p.id}
                src={p.url}
                alt={p.caption || c.displayName}
                className="aspect-square rounded-xl object-cover"
              />
            ))}
          </div>
        </>
      ) : null}

      {wrapped ? (
        <Link
          href={`/ssas/${c.slug}/wrapped`}
          className={`block rounded-2xl bg-teal p-5 text-white transition-colors hover:bg-teal-ink ${photos.length ? 'mt-4' : ''}`}
        >
          <div className="text-[11px] uppercase tracking-widest text-gold">{wrapped.school_year} Wrapped</div>
          <div className="mt-1 font-display text-lg font-bold">See the year in numbers →</div>
        </Link>
      ) : null}
    </section>
  );
}
