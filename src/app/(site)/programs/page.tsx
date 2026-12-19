import Link from 'next/link';
import Image from 'next/image';
import FadeUp from '@/components/FadeUp';
import Card from '@/components/Card';
import { PageHeader } from '@/components/Section';
import { getPrograms, urlFor } from '@/lib/sanity';
import { programFallbacks } from '@/lib/program-fallbacks';
import { pageMetadata } from '@/lib/seo';
import LatestPosts from '@/components/LatestPosts';

export const revalidate = 3600;
export const metadata = pageMetadata({
  path: '/programs',
  title: 'Programs',
  description:
    'USM programs for Sikh students: Camp Kudrat, Gurmat Sangeet, 13Hacks, free LSAT prep, Inter-SSA conferences, leadership retreats, and Khudrang Roots.',
});

const pillarOrder = ['Sikhi Development', 'Professional Development', 'SSA Network'];

export default async function Programs() {
  let programs: any[] = [];
  try { programs = await getPrograms(); } catch {}
  if (!programs || programs.length === 0) programs = programFallbacks;

  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <FadeUp>
        <PageHeader
          title="Programs"
          intro="Three pillars, one idea: you should be able to go as far as you want without leaving your Sikhi at the door. Here is everything you can plug into."
        />
      </FadeUp>

      {pillarOrder.map((pillar) => {
        const items = programs.filter((p) => p.pillar === pillar && !p.hidden);
        if (!items.length) return null;
        return (
          <FadeUp key={pillar} className="mt-14">
            <h2 className="mb-5 border-t border-ink pt-4 font-display text-2xl font-bold text-navy">{pillar}</h2>
            <div className="grid gap-5 md:grid-cols-2">
              {items.map((p) => (
                <Card key={p.slug} href={`/programs/${p.slug}`} padded={false}>
                  {/* next/image: these were the heaviest assets on the site.
                      `sizes` tells Next to serve a ~half-width image on desktop
                      instead of the full source. alt="" is deliberate — the
                      program title renders directly beneath. */}
                  <div className="relative aspect-[16/8] overflow-hidden bg-brand-tint">
                    {p.coverImage ? (
                      <Image
                        src={urlFor(p.coverImage).width(800).height(400).url()}
                        alt=""
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] motion-reduce:transition-none"
                      />
                    ) : p.image ? (
                      <Image
                        src={p.image}
                        alt=""
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] motion-reduce:transition-none"
                      />
                    ) : null}
                  </div>
                  <div className="p-6">
                    <h3 className="font-display text-xl font-semibold text-ink group-hover:text-brand">{p.title}</h3>
                    {p.tagline && <p className="mt-1 text-muted">{p.tagline}</p>}
                  </div>
                </Card>
              ))}
            </div>

          </FadeUp>
        );
      })}

      {/* Internal links into the blog. */}
      <div className="mt-20">
        <LatestPosts />
      </div>
    </div>
  );
}
