// About. Copy is unchanged from before the refresh (the four pillars are
// mission language; edits need director review). The timeline, the four S's
// and the mission are editable blocks in Supabase site_sections (migration 021),
// changed only through the approvals queue; the in-repo copy in
// src/lib/site-section-defaults.json is the fallback.
import Link from 'next/link';
import { buttonClass } from '@/components/Button';
import { ArrowRight } from '@/components/icons';
import { pageMetadata } from '@/lib/seo';
import { getSection } from '@/lib/site-sections';

export const metadata = pageMetadata({
  path: '/about',
  title: 'About',
  description:
    'How four students turned isolated Sikh Student Associations into United Sikh Movement, a network of 40+ SSAs built on Simran, Seva, Sangat, and Academics.',
});
export const revalidate = 300;

// Timeline: verified dates only (DESIGN.md source list). Add a row only with a source.
export default async function About() {
  const [timeline, fourS, mission] = await Promise.all([
    getSection('about/timeline'),
    getSection('about/four_s'),
    getSection('about/mission'),
  ]);
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-wrap px-6 pb-16 pt-12 md:pb-24 md:pt-20">
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-[-0.03em] md:text-6xl">
            It started with four students who wanted more for SSAs.
          </h1>
        </div>
      </section>

      <section className="mx-auto grid max-w-wrap gap-12 px-6 py-14 md:grid-cols-[1.4fr_1fr] md:gap-16 md:py-20">
        <div className="space-y-5 text-lg leading-relaxed text-ink">
          <p>
            Sikh students across California were carrying the same weight alone:
            excelling in class while staying true to their identity, searching
            for mentors who understood their journey, building careers without
            compromising their values. The Sikh Student Associations existed —
            but each one was an island.
          </p>
          <p>
            So a handful of students decided the islands should be a network.
            What began as Southern California SSAs gathering for divaans and
            conferences became United Sikh Movement — today{' '}
            <strong className="text-navy">40+ SSAs in the network</strong>, the largest Sikh student network in
            America and the second largest in the world.
          </p>
          <p>
            What started as a local network became an ecosystem. Today USM
            doesn&apos;t just connect SSAs — it invests in them, builds leaders
            within them, and surrounds Sikh youth with the mentorship,
            programming, and community they need to thrive in every arena they
            enter. From the largest Sikh hackathon in America to Gurbani
            workshops on UC campuses, USM is building something no one built
            for us.
          </p>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-navy">Timeline</h2>
          <ol className="mt-4 border-t border-ink">
            {timeline.map((t) => (
              <li key={t.when} className="grid grid-cols-[5.5rem_1fr] gap-4 border-b border-rule py-4">
                <span className="tabular font-display font-semibold text-brand">{t.when}</span>
                <span className="text-ink">{t.what}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-cream">
        <div className="mx-auto max-w-wrap px-6 py-14 md:py-20">
          <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-navy md:text-[40px]">
            Simran. Seva. Sangat. Academics.
          </h2>
          <div className="mt-8 grid border-t border-ink sm:grid-cols-2 lg:grid-cols-4">
            {fourS.map((p, i) => (
              <article key={p.s} className={`border-b border-rule-warm py-6 lg:border-b-0 lg:pr-6 ${i ? 'lg:border-l lg:pl-6' : ''}`}>
                <h3 className="font-display text-xl font-semibold text-ink">{p.s}</h3>
                <p className="mt-2 leading-relaxed text-muted">{p.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-wrap px-6 py-14 md:py-20">
        <div className="rounded-panel bg-navy p-8 text-white md:p-12">
          <h2 className="font-display text-lg font-semibold text-accent">Our mission</h2>
          <p className="mt-3 max-w-3xl font-serif text-2xl font-medium italic leading-snug md:text-[32px]">
            {mission.text}
          </p>
        </div>

        <h2 className="mt-16 font-display text-3xl font-bold tracking-[-0.02em] text-navy">Leadership</h2>
        <div className="mt-5 flex max-w-xl items-center gap-5 border-y border-rule py-5">
          {/* TODO(interns): headshot from Flickr */}
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand-tint font-display font-bold text-navy" aria-hidden>
            HK
          </div>
          <div>
            <div className="font-display text-lg font-semibold text-ink">Harsimran Kaur</div>
            <div className="text-sm text-muted">Executive Director</div>
          </div>
        </div>
        {/* TODO(interns): full team grid — names, roles, photos, pending roster from Simar */}
        <p className="mt-4 max-w-xl text-muted">
          Behind her: regional teams across the West Coast, Midwest, and East
          Coast, plus student sevadaars across the network — people who were in
          your seat not long ago. USM is 100% volunteer-led.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/ssas" className={buttonClass('navy')}>
            Find your sangat
            <ArrowRight />
          </Link>
          <Link href="/join-network" className={buttonClass('outline')}>Join the network</Link>
        </div>
      </section>
    </>
  );
}
