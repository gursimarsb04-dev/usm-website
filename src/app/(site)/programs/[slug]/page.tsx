import Link from 'next/link';
import { notFound } from 'next/navigation';
import ProgramInterestForm from '@/components/forms/ProgramInterestForm';
import { ArrowRight } from '@/components/icons';
import { sanity, urlFor } from '@/lib/sanity';
import { programFallbacks } from '@/lib/program-fallbacks';
import { pageMetadata } from '@/lib/seo';

export const revalidate = 3600;

// Description = the program's own site copy, cut at a word boundary.
function clip(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  return cut.slice(0, cut.lastIndexOf(' ')) + '...';
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  let p: any = null;
  try {
    p = await sanity.fetch(`*[_type=="program" && slug.current==$slug][0]{title, tagline}`, { slug: params.slug });
  } catch {}
  const fb = programFallbacks.find((f) => f.slug === params.slug);
  const title = p?.title ?? fb?.title;
  if (!title) return { title: 'Program not found' };
  const description = fb?.body ? clip(fb.body) : p?.tagline ?? fb?.tagline;
  return pageMetadata({ path: `/programs/${params.slug}`, title, description, image: fb?.image });
}

export default async function ProgramPage({ params }: { params: { slug: string } }) {
  const fb = programFallbacks.find((f) => f.slug === params.slug);
  // Hidden programs (not Current in Notion) don't render, even by direct URL.
  if (fb?.hidden) notFound();

  let p: any = null;
  try {
    p = await sanity.fetch(
      `*[_type=="program" && slug.current==$slug][0]{title, pillar, tagline, description, coverImage, gallery, hidden}`,
      { slug: params.slug }
    );
  } catch {}
  if (p?.hidden) notFound();
  if (!p) {
    if (!fb) notFound();
    // Render the fallback body as a single description block.
    p = { ...fb, description: [{ _type: 'block', children: [{ text: fb.body }] }] };
  }
  const stats = p.stats ?? fb?.stats;
  const testimonial = p.testimonial ?? fb?.testimonial;

  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <Link href="/programs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-hover">
        <ArrowRight className="h-4 w-4 rotate-180" />
        All programs
      </Link>
      <div className="mt-6 grid gap-12 md:grid-cols-[1.4fr_1fr] md:gap-16">
        <div>
          {p.pillar && <p className="font-display text-sm font-semibold text-brand">{p.pillar}</p>}
          <h1 className="mt-1 font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">{p.title}</h1>
          {p.tagline && <p className="mt-3 text-xl leading-snug text-muted">{p.tagline}</p>}
          {p.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlFor(p.coverImage).width(1200).url()} alt={p.title} className="mt-8 w-full rounded-panel" />
          ) : p.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image} alt={p.title} className="mt-8 w-full rounded-panel" />
          ) : null}
          <div className="mt-8 max-w-[38em] text-lg leading-relaxed text-ink">
            {(p.description || []).map((block: any, i: number) =>
              block._type === 'block' ? (
                <p key={i} className="mb-4">
                  {block.children?.map((c: any) => c.text).join('')}
                </p>
              ) : null
            )}
          </div>
          {testimonial && (
            <figure className="mt-8 border-l-0 border-t border-ink pt-6">
              <blockquote className="m-0 font-serif text-2xl font-medium italic leading-snug text-navy">“{testimonial}”</blockquote>
              <figcaption className="mt-3 text-sm text-muted">A USM student</figcaption>
            </figure>
          )}
        </div>

        <aside className="space-y-8 self-start">
          {stats?.length > 0 && (
            <dl className="m-0 border-t border-ink">
              {stats.map((s: any) => (
                <div key={s.label} className="flex items-baseline gap-5 border-b border-rule py-4">
                  <dt className="order-last text-[15px] text-ink">{s.label}</dt>
                  <dd className="tabular m-0 flex-[0_0_6rem] font-serif text-[40px] font-semibold italic leading-none text-brand">{s.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {fb?.interestForm && (
            <section id="signup" className="scroll-mt-24 rounded-panel bg-stone p-6 md:p-8">
              <h2 className="mb-5 font-display text-2xl font-bold text-navy">{fb.formLabel ?? 'Sign up'}</h2>
              <ProgramInterestForm program={fb.slug} cta={fb.formLabel ?? 'Sign up'} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
