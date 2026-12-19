'use client';
// Client half of /news: owns the category filter, renders the card grid.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import FilterPills from '@/components/FilterPills';
import Card from '@/components/Card';
import EmptyState from '@/components/EmptyState';
import { NEWS_CATEGORIES } from '@/lib/news-fallbacks';

export default function NewsList({ posts }: { posts: any[] }) {
  const [cat, setCat] = useState<string | null>(null);

  // Only show filters for categories that actually have posts.
  const { present, counts } = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of posts) if (p.category) counts[p.category] = (counts[p.category] ?? 0) + 1;
    return { present: NEWS_CATEGORIES.filter((c) => counts[c]), counts };
  }, [posts]);

  const shown = cat ? posts.filter((p) => p.category === cat) : posts;

  return (
    <>
      {present.length > 1 && (
        <div className="mt-8 md:mt-10">
          <FilterPills options={[...present]} counts={counts} onChange={setCat} />
        </div>
      )}

      <div className="mt-8 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <Card key={p.slug} interactive padded={false} className="flex flex-col overflow-hidden">
            {p.coverImageUrl && (
              // `fill` + `sizes` so Next serves a correctly-sized, lazy-loaded
              // image per breakpoint. alt="" is deliberate: the post title sits
              // directly below, so describing the image repeats it.
              <div className="relative aspect-[16/9] w-full">
                <Image
                  src={p.coverImageUrl}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover"
                />
              </div>
            )}
            <div className="flex flex-1 flex-col p-5 md:p-6">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {p.category && (
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-gold-deep">
                    {p.category}
                  </span>
                )}
                {p.draft && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-900">
                    Draft
                  </span>
                )}
              </div>
              <h2 className="mt-2 font-display text-lg font-semibold leading-snug text-teal-ink md:text-xl">
                <Link href={`/news/${p.slug}`} className="hover:text-teal">
                  {p.title}
                </Link>
              </h2>
              {p.excerpt && (
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-teal-ink/70">{p.excerpt}</p>
              )}
              <p className="mt-auto pt-4 text-xs text-teal-soft">
                {p.author && <span className="text-teal-ink/70">{p.author}</span>}
                {p.author && p.publishedAt && ' · '}
                {p.publishedAt &&
                  new Date(p.publishedAt).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
              </p>
            </div>
          </Card>
        ))}
      </div>

      {shown.length === 0 && (
        <EmptyState
          className="mt-8"
          title="No posts in this category yet"
          body="Stories from across the movement, chapter wins, student research, and guest speakers, land here as they're published."
          actionLabel="Read all stories →"
          actionHref="/news"
        />
      )}
    </>
  );
}
