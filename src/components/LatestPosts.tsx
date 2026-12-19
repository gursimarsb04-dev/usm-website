// "From the blog": the three newest posts, for internal linking from the
// homepage and /programs. Same merged source as /news (Sanity + repo posts).
import Link from 'next/link';
import Image from 'next/image';
import Card from '@/components/Card';
import FadeUp from '@/components/FadeUp';
import { SectionHeading } from '@/components/Section';
import { getAllPosts } from '@/lib/blog';
import { urlFor } from '@/lib/sanity';
import { ArrowRight } from '@/components/icons';

export default async function LatestPosts({ count = 3 }: { count?: number }) {
  const posts = (await getAllPosts()).slice(0, count);
  if (!posts.length) return null;

  return (
    <FadeUp>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading>From the blog</SectionHeading>
        <Link href="/news" className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-brand hover:text-brand-hover">
          All posts
          <ArrowRight />
        </Link>
      </div>
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {posts.map((p) => {
          const cover = p.coverImage ? urlFor(p.coverImage).width(600).height(340).url() : p.coverImageUrl;
          return (
            <Card key={p.slug} interactive padded={false} className="flex flex-col">
              {cover && (
                <div className="relative w-full aspect-[16/9]">
                  {/* alt="" on purpose: the linked title sits right below. */}
                  <Image src={cover} alt="" fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" />
                </div>
              )}
              <div className="p-6">
                {p.category && (
                  <span className="rounded-btn bg-brand-tint px-2.5 py-1 text-xs font-semibold text-navy">
                    {p.category}
                  </span>
                )}
                <h3 className="mt-3 font-display text-lg font-semibold text-ink">
                  <Link href={`/news/${p.slug}`} className="hover:text-brand">
                    {p.title}
                  </Link>
                </h3>
                {p.excerpt && <p className="mt-2 line-clamp-3 text-sm text-muted">{p.excerpt}</p>}
              </div>
            </Card>
          );
        })}
      </div>
    </FadeUp>
  );
}
