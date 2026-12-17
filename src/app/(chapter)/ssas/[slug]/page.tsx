// Standalone chapter link-in-bio landing page (/ssas/<slug>).
// Mobile-first, chapter-first — minimal USM chrome lives in (chapter)/layout.
import { notFound } from 'next/navigation';
import FadeUp from '@/components/FadeUp';
import JsonLd from '@/components/JsonLd';
import { supabasePublic } from '@/lib/supabase-public';
import { getChapter, getAllChapters, nearbyChapters, chapterHeading, type Chapter } from '@/lib/chapters';
import { chapterSchema, faqSchema } from '@/lib/schema';
import { pageMetadata } from '@/lib/seo';
import type { USMEvent, Wrapped } from '@/lib/types';
import ChapterEditBar from '@/components/ssa/ChapterEditBar';
import ChapterHero from '@/components/ssa/ChapterHero';
import ChapterPrimaryCta from '@/components/ssa/ChapterPrimaryCta';
import ChapterQuickFacts from '@/components/ssa/ChapterQuickFacts';
import ChapterEvents from '@/components/ssa/ChapterEvents';
import ChapterWelcome from '@/components/ssa/ChapterWelcome';
import ChapterAbout from '@/components/ssa/ChapterAbout';
import ChapterLinksHub from '@/components/ssa/ChapterLinksHub';
import ChapterPhotos from '@/components/ssa/ChapterPhotos';
import ChapterBoard from '@/components/ssa/ChapterBoard';
import ChapterFaq, { chapterFaq } from '@/components/ssa/ChapterFaq';
import ChapterFooter from '@/components/ssa/ChapterFooter';
import { mainOriginForChapterRequest } from '@/lib/chapter-request';
import { isMinisite } from '@/lib/chapter-minisite';
import ChapterMinisite from '@/components/ssa/minisite/ChapterMinisite';

export const revalidate = 300;

const UUID = /^[0-9a-f-]{36}$/i;

function pageTitle(c: Chapter): string {
  for (const t of [`${c.school} Sikh Student Association`, `${c.displayName} | ${c.school}`, `${c.school} SSA`]) {
    if (t.length < 60) return t;
  }
  return c.displayName;
}

function pageDescription(c: Chapter): string {
  const where = c.city ? ` in ${c.city}${c.state ? `, ${c.state}` : ''}` : '';
  const ig = c.instagram ? `, Instagram @${c.instagram.handle}` : '';
  return `${chapterHeading(c)}: the Sikh Student Association at ${c.school}${where}. What the chapter does, how to join${ig}, and upcoming events.`;
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const c = await getChapter(params.slug);
  if (!c) return { title: 'Chapter not found' };
  return {
    ...pageMetadata({ path: `/ssas/${c.slug}`, title: pageTitle(c), absoluteTitle: true, description: pageDescription(c) }),
    ...(c.indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ChapterPage({ params }: { params: { slug: string } }) {
  const c = await getChapter(params.slug);
  if (!c) notFound();

  let chapterEvents: USMEvent[] = [];
  let photos: { id: string; url: string; caption?: string }[] = [];
  let wrapped: Wrapped | null = null;
  if (UUID.test(c.id)) {
    try {
      const sb = supabasePublic();
      const [{ data: ev }, { data: wr }, { data: ph }] = await Promise.all([
        sb
          .from('events')
          .select('*')
          .eq('ssa_id', c.id)
          .eq('status', 'approved')
          .gte('starts_at', new Date().toISOString())
          .order('starts_at')
          .limit(isMinisite(c.slug) ? 4 : 3),
        sb
          .from('wrapped_submissions')
          .select('*')
          .eq('ssa_id', c.id)
          .eq('published', true)
          .order('school_year', { ascending: false })
          .limit(1),
        c.claimed
          ? sb.from('ssa_photos').select('*').eq('ssa_id', c.id).order('created_at', { ascending: false }).limit(8)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      chapterEvents = ((ev as USMEvent[]) ?? []).filter((e: any) => e.status === 'approved');
      photos = (ph as any[]) ?? [];
      wrapped = (wr?.[0] as Wrapped) ?? null;
    } catch {}
  }

  const nearby = nearbyChapters(c, await getAllChapters());
  const faq = chapterFaq(c);
  const nextEvent = chapterEvents[0] ?? null;
  const mainOrigin = mainOriginForChapterRequest();

  if (isMinisite(c.slug)) {
    return (
      <>
        <ChapterEditBar slug={c.slug} mainOrigin={mainOrigin} />
        <JsonLd data={[chapterSchema(c), ...(faq ? [faqSchema(faq.plain)] : [])]} />
        <ChapterMinisite chapter={c} events={chapterEvents} photos={photos} wrapped={wrapped} faq={faq} nearby={nearby} />
        <ChapterFooter chapter={c} nearby={[]} />
      </>
    );
  }

  return (
    <>
      <ChapterEditBar slug={c.slug} mainOrigin={mainOrigin} />
      <JsonLd data={[chapterSchema(c), ...(faq ? [faqSchema(faq.plain)] : [])]} />

      <ChapterHero chapter={c} />

      <div className="mx-auto max-w-lg space-y-8 px-5 pb-4 pt-5">
        <FadeUp>
          <ChapterPrimaryCta chapter={c} nextEvent={nextEvent} />
        </FadeUp>

        <FadeUp>
          <ChapterQuickFacts chapter={c} />
        </FadeUp>

        <FadeUp>
          <ChapterEvents chapter={c} events={chapterEvents} />
        </FadeUp>

        <FadeUp>
          <ChapterWelcome chapter={c} />
        </FadeUp>

        <FadeUp>
          <ChapterAbout chapter={c} />
        </FadeUp>

        <FadeUp>
          <ChapterLinksHub chapter={c} />
        </FadeUp>

        <FadeUp>
          <ChapterPhotos chapter={c} photos={photos} wrapped={wrapped} />
        </FadeUp>

        <FadeUp>
          <ChapterBoard chapter={c} />
        </FadeUp>

        {faq ? (
          <FadeUp>
            <ChapterFaq chapter={c} faq={faq} />
          </FadeUp>
        ) : null}
      </div>

      <ChapterFooter chapter={c} nearby={nearby} />
    </>
  );
}
