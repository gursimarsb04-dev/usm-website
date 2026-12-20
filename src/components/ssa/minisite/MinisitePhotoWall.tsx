import Link from 'next/link';
import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';
import type { Wrapped } from '@/lib/types';
import { ArrowRight, ExternalArrow } from '@/components/icons';

export default function MinisitePhotoWall({
  chapter: c,
  photos,
  content,
  wrapped,
}: {
  chapter: Chapter;
  photos: { id: string; url: string; caption?: string }[];
  content: ChapterMinisiteContent;
  wrapped: Wrapped | null;
}) {
  const items = [
    ...photos.map((p) => ({ key: p.id, src: p.url, alt: p.caption || c.displayName, caption: p.caption })),
    ...(content.photos ?? []).map((p) => ({ key: p.src, src: p.src, alt: p.alt, caption: p.caption })),
  ].slice(0, 8);
  const albums = content.albums ?? [];
  if (!items.length && !albums.length && !wrapped) return null;

  return (
    <section className="mx-auto max-w-wrap px-5 py-14 sm:px-8 lg:py-20">
      <FadeUp>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">In pictures</p>
            <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">Moments</h2>
          </div>
        </div>
      </FadeUp>

      {items.length ? (
        <div className={`mt-8 grid gap-4 ${items.length === 1 ? '' : 'sm:grid-cols-2'} ${items.length > 2 ? 'lg:grid-cols-3' : ''}`}>
          {items.map((p, i) => (
            <FadeUp key={p.key} delay={i * 80}>
              <figure className="group relative overflow-hidden rounded-panel">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.src}
                  alt={p.alt}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                {p.caption ? (
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-5 pb-4 pt-10 font-display font-semibold text-white">
                    {p.caption}
                  </figcaption>
                ) : null}
              </figure>
            </FadeUp>
          ))}
        </div>
      ) : null}

      {albums.length || wrapped ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {albums.map((a) => (
            <a
              key={a.href}
              href={a.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-4 rounded-panel border border-sc-primary/10 px-5 py-4 transition-colors hover:border-sc-primary/30"
            >
              {a.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.cover} alt="" loading="lazy" className="h-20 w-28 shrink-0 rounded-xl object-cover" />
              ) : null}
              <span className="flex-1">
                <span className="block font-display font-semibold text-sc-primary">{a.title}</span>
                <span className="block text-sm text-stone-500">{a.count ? `${a.count} photos on Flickr` : 'Full album on Flickr'}</span>
              </span>
              <ExternalArrow className="h-4 w-4 text-stone-400" />
            </a>
          ))}
          {wrapped ? (
            <Link
              href={`/ssas/${c.slug}/wrapped`}
              className="flex items-center justify-between gap-4 rounded-panel bg-sc-primary px-5 py-4 text-sc-on-primary"
            >
              <span>
                <span className="block text-xs uppercase tracking-widest text-sc-secondary">{wrapped.school_year} Wrapped</span>
                <span className="block font-display font-semibold">See the year in numbers</span>
              </span>
              <ArrowRight className="h-4 w-4 text-sc-secondary" />
            </Link>
          ) : null}
        </div>
      ) : null}
      {content.photos?.length || albums.length ? (
        <p className="mt-3 text-xs text-stone-400">Photos: United Sikh Movement</p>
      ) : null}
    </section>
  );
}
