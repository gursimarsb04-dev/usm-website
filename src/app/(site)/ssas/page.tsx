// SSA directory: the 24 chapters confirmed for 2025-26, on a map and in a list,
// filterable by region and name. Other chapters keep their own pages.
import Link from 'next/link';
import ChapterDirectory, { type DirectoryChapter } from '@/components/ChapterDirectory';
import { buttonClass } from '@/components/Button';
import { CONFIRMED_CHAPTERS, getConfirmedChapters } from '@/lib/confirmed-chapters';
import { chapterInstagram } from '@/lib/ssa-instagram';
import { correctedSSA } from '@/lib/chapters';
import { pageMetadata } from '@/lib/seo';

export const revalidate = 300;
export const metadata = pageMetadata({
  path: '/ssas',
  title: 'Find Your SSA',
  description:
    'Find the Sikh Student Association on your campus. Browse the USM map of SSA chapters at colleges across the US and connect with your sangat.',
});

const REGIONS = ['West Coast', 'East Coast', 'Midwest', 'Texas'];

export default async function SSADirectory() {
  const meta = new Map(CONFIRMED_CHAPTERS.map((c) => [c.slug, c]));
  const chapters: DirectoryChapter[] = (await getConfirmedChapters())
    .map((s) => {
      // Never link an Instagram account flagged as not the chapter's own.
      const fixed = correctedSSA(s);
      const safe = chapterInstagram[s.slug]?.confidence === 'low' ? { ...fixed, instagram_handle: null } : fixed;
      const m = meta.get(s.slug);
      return { ...safe, region: m?.region ?? 'Other', label: m?.label ?? s.name };
    });

  return (
    <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">Find your SSA</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
        40+ SSAs across the network. The map shows the {chapters.length} chapters confirmed for 2025–26. Tap a pin
        or filter by region to find yours.
      </p>

      <ChapterDirectory chapters={chapters} regions={REGIONS.filter((r) => chapters.some((c) => c.region === r))} />

      <section className="mt-16 flex flex-col gap-6 rounded-panel bg-navy p-8 text-white md:flex-row md:items-center md:justify-between md:p-10">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-[-0.02em]">No SSA at your school?</h2>
          <p className="mt-2 text-muted-on-navy">We’ll help you start one, starter kit included.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/start-an-ssa" className={buttonClass('accent')}>Start an SSA</Link>
          <Link href="/join-network" className={buttonClass('outline-on-navy')}>Join the network</Link>
        </div>
      </section>
    </div>
  );
}
