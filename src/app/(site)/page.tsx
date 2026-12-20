// Homepage, direction J v2 (DESIGN.md §5, docs/REFRESH_PLAN.md step 3).
// Every number on this page is in DESIGN.md's verified source list: Notion
// records marked Current and verified, or approved Story Bank summaries. Do not
// add a stat here without a source, response count and date.
import Image from 'next/image';
import Link from 'next/link';
import ChapterMarquee from '@/components/ChapterMarquee';
import JsonLd from '@/components/JsonLd';
import LatestPosts from '@/components/LatestPosts';
import CampusSearch, { type CampusOption } from '@/components/home/CampusSearch';
import PathTabs from '@/components/home/PathTabs';
import { CountdownBadge, CountdownTiles } from '@/components/home/Countdown';
import { ArrowRight } from '@/components/icons';
import { buttonClass } from '@/components/Button';
import { pageMetadata } from '@/lib/seo';
import { organizationSchema } from '@/lib/schema';
import { CONFIRMED_CHAPTERS, getConfirmedChapters } from '@/lib/confirmed-chapters';
import { chapterShareUrl } from '@/lib/subdomain';
import { getNextFlagship } from '@/lib/events-catalog';
import { getCatalog } from '@/lib/events-db';
import { getAnnouncementByPlacement } from '@/lib/content';

// Hero caption and countdown come from Supabase; re-check every minute.
export const revalidate = 60;

export const metadata = pageMetadata({
  path: '/',
  title: 'United Sikh Movement | Sikh Student Association Network',
  absoluteTitle: true,
  description:
    'United Sikh Movement supports 40+ campus Sikh Student Associations with free toolkits, leadership retreats, conferences and programs rooted in Sikhi.',
});

const DONATE_URL = 'https://dvnetwork.org/organizations/united-sikh-movement';
const MENTOR_MAIL = 'mailto:info@unitedsikhmovement.org?subject=Becoming%20a%20USM%20Mentor';

// Local photos already published on the site. Captions name only what is
// known about each photo; years are left off where the album date isn't confirmed.
// The first caption is editable: announcements row with placement
// 'home_hero_caption' (migration 018). This value is the fallback.
const prints = [
  { src: '/photos/prog-hackathon.jpg', alt: 'Participants and mentors of 13Hacks 2026 gathered on stage at UC Berkeley', w: 1200, h: 800, caption: '13Hacks · Jan 2027', cls: 'md:left-0 md:top-2.5 md:w-[56%] md:-rotate-2', ratio: 'aspect-[4/3] md:aspect-[4/5]' },
  { src: '/photos/hero.jpg', alt: 'A large group of Sikh students posing on a lawn under autumn trees at an Inter-SSA Conference', w: 2400, h: 1600, caption: 'Inter-SSA Conference', cls: 'hidden md:block md:right-0 md:top-0 md:w-[44%] md:rotate-[2.5deg]', ratio: 'aspect-square' },
  { src: '/photos/prog-leadership-retreat.jpg', alt: 'SSA leaders cheering together outside a wooden lodge at a USM Leadership Retreat', w: 1600, h: 1066, caption: 'Leadership Retreat', cls: 'hidden md:block md:bottom-0 md:right-[6%] md:w-[46%] md:-rotate-1', ratio: 'aspect-[4/3]' },
];

const stats = [
  { value: '40+', label: 'SSAs in the network' },
  { value: '120+', label: 'Student leaders trained' },
  { value: '1,778', label: 'Event attendees, Fall 2025 and Spring 2026' },
  { value: '501(c)(3)', label: 'Fiscal sponsor for campus SSAs' },
];

const paths = [
  {
    key: 'lead',
    label: 'I run an SSA',
    title: 'The SSA Hub',
    blurb: 'Free guides and support for your board. Use what helps; no reporting required.',
    cta: { label: 'Open the SSA Hub', href: '/resources' },
    links: [
      { title: 'Start', note: 'Start an SSA and get a USM point of contact.', href: '/start-an-ssa' },
      { title: 'Run', note: 'Event kits, promotion templates and the USM calendar.', href: '/resources' },
      { title: 'Grow', note: 'Leadership Retreat and the Inter-SSA Conference.', href: '/events' },
      { title: 'Fund', note: "Fundraise under USM's EIN with fiscal sponsorship.", href: '/resources' },
    ],
  },
  {
    key: 'student',
    label: "I'm a student",
    title: 'Find your sangat',
    blurb: 'Connect with the SSA on your campus, or bring one to it.',
    cta: { label: 'See the map', href: '/ssas' },
    links: [
      { title: 'Find your SSA', note: `${CONFIRMED_CHAPTERS.length} confirmed chapters on the map.`, href: '/ssas' },
      { title: 'Upcoming events', note: 'Flagships and chapter events near you.', href: '/events' },
      { title: 'Programs', note: 'Camp Kudrat, 13Hacks, LSAT Prep and more.', href: '/programs' },
      { title: 'Start an SSA', note: 'No SSA yet? We will help you set one up.', href: '/start-an-ssa' },
    ],
  },
  {
    key: 'give',
    label: 'I want to give',
    title: 'Back Sikh students',
    blurb: 'Your dasvandh goes to a 501(c)(3) that supports campus SSAs.',
    cta: { label: 'Donate', href: '/donate' },
    links: [
      { title: 'Give through Dasvandh Network', note: 'One-time or monthly.', href: DONATE_URL },
      { title: 'Partner with USM', note: 'Sponsor a flagship or a program.', href: '/partners' },
      { title: 'See our programs', note: 'Where students meet USM.', href: '/programs' },
    ],
  },
  {
    key: 'alum',
    label: "I'm an alum",
    title: 'Give back as an alum',
    blurb: 'Stay close on your own terms. Mentor if and when you want.',
    cta: { label: 'Get alumni updates', href: '#newsletter' },
    links: [
      { title: 'Mentor at 13Hacks', note: 'Last year 26 mentors joined.', href: MENTOR_MAIL },
      { title: 'Find your old SSA', note: 'See what your chapter is up to now.', href: '/ssas' },
      { title: 'Stay on the email list', note: 'One email a month. Choose "Alum or supporter".', href: '#newsletter' },
    ],
  },
];

const pillars = [
  { name: 'Sikhi development', line: 'Stay rooted while you grow.', body: 'Camp Kudrat, Gurbani workshops and study circles.', proof: '100%', proofNote: 'of Camp Kudrat 2025 campers would recommend it · 31 responses' },
  { name: 'Professional development', line: 'Learn from Sikhs who made it.', body: '13Hacks, Safal Summit, LSAT Prep and case competitions.', proof: '34', proofNote: 'LSAT Prep sign-ups from 30 schools in 2026' },
  { name: 'SSA collective', line: '40+ SSAs. One sangat.', body: 'Retreats, conferences and chapter support.', proof: '9 of 9', proofNote: 'Fall 2025 retreat leaders left more confident leading their SSA' },
];

const voices = [
  { value: '81%', label: 'Very Satisfied at the 2026 Inter-SSA Conference at USC', source: '27 responses · Nov 2026' },
  { value: '9.7/10', label: 'Fall 2025 Leadership Retreat rating', source: '9 responses · Sep 2025' },
  { value: '4.73/5', label: 'How 13Hacks 2026 hackers rated the weekend', source: '12 responses · Sep–Oct 2026' },
];

const fmtRange = (a: string, b?: string) => {
  const o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' };
  const s = new Date(a).toLocaleDateString('en-US', o);
  if (!b) return s;
  // endsAt is exclusive (midnight after the last day).
  const e = new Date(Date.parse(b) - 1);
  return `${s}–${e.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'America/Los_Angeles' })}`;
};

export default async function Home() {
  const serverNow = Date.now();
  const rows = await getConfirmedChapters();
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const options: CampusOption[] = CONFIRMED_CHAPTERS.filter((c) => bySlug.has(c.slug)).map((c) => {
    const r = bySlug.get(c.slug)!;
    return { slug: c.slug, label: c.label, school: r.school ?? r.name, city: [r.city, r.state].filter(Boolean).join(', '), href: chapterShareUrl({ slug: c.slug }) };
  });

  const [catalog, heroCaption] = await Promise.all([getCatalog(), getAnnouncementByPlacement('home_hero_caption')]);
  const flagship = getNextFlagship(serverNow, catalog);
  const heroPrints = heroCaption ? prints.map((p, i) => (i === 0 ? { ...p, caption: heroCaption.title } : p)) : prints;
  const shortName = flagship?.title.replace(/\s+\d{4}$/, '') ?? '';

  return (
    <>
      <JsonLd data={organizationSchema()} />

      {/* Hero: continues the navy header */}
      <section className="bg-navy text-white">
        <div className="mx-auto grid max-w-wrap items-center gap-9 px-6 pb-14 pt-10 md:grid-cols-[1.05fr_1fr] md:gap-14 md:pb-24 md:pt-20">
          <div>
            <h1 className="font-display text-[46px] font-bold leading-none tracking-[-0.03em] md:text-[76px]">
              Run it like a <span className="shadow-[inset_0_-10px_0_theme(colors.accent.DEFAULT)]">movement.</span>
            </h1>
            <p className="mt-7 max-w-[30em] text-[17px] leading-relaxed text-muted-on-navy md:text-[19px]">
              Built by Sikh students since 2014. Free toolkits, leadership retreats and a national sangat for 40+ campus
              Sikh Student Associations. Take what helps, skip what doesn&apos;t.
            </p>
            <CampusSearch options={options} />
            <p className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-muted-on-navy">
              <span>
                Lead an SSA?{' '}
                <Link href="/resources" className="font-bold text-white underline-offset-4 hover:text-accent hover:underline">
                  Open the SSA Hub
                </Link>
              </span>
              <span>
                No SSA yet?{' '}
                <Link href="/start-an-ssa" className="font-bold text-white underline-offset-4 hover:text-accent hover:underline">
                  Start one
                </Link>
              </span>
            </p>
          </div>

          <div className="relative md:h-[460px]" role="group" aria-label="Photos from USM events">
            {heroPrints.map((p, i) => (
              <figure
                key={p.src}
                className={`relative m-0 -rotate-[1.5deg] bg-white px-2.5 pt-2.5 shadow-[0_18px_40px_rgba(0,0,0,.35)] md:absolute ${p.cls}`}
              >
                <Image
                  src={p.src}
                  alt={p.alt}
                  width={p.w}
                  height={p.h}
                  sizes="(min-width: 768px) 320px, 100vw"
                  priority={i === 0}
                  className={`block w-full object-cover ${p.ratio}`}
                />
                <figcaption className="px-0.5 pb-2.5 pt-2 font-serif text-lg font-semibold italic text-ink">{p.caption}</figcaption>
              </figure>
            ))}
            {flagship?.startsAt && (
              <CountdownBadge startsAt={flagship.startsAt} serverNow={serverNow} shortName={shortName} href="#flagship" />
            )}
          </div>
        </div>
      </section>

      <ChapterMarquee />

      {/* Stats */}
      <section className="bg-cream">
        <dl className="mx-auto grid max-w-wrap grid-cols-2 gap-6 px-6 py-8 font-display md:grid-cols-4 md:py-11">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse justify-end border-t border-rule-warm pt-4">
              <dt className="mt-1 font-body text-sm text-muted">{s.label}</dt>
              <dd className="tabular m-0 text-[34px] font-bold tracking-[-0.02em] text-navy md:text-[44px]">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Pick your path */}
      <section className="mx-auto mt-16 max-w-wrap px-6 md:mt-24">
        <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-navy md:text-[40px]">Pick your path</h2>
        <p className="mt-2.5 max-w-[40em] text-muted">
          USM is a resource, not a requirement. Pick one and we&apos;ll show you where to start.
        </p>
        <PathTabs paths={paths} />
      </section>

      {/* Three pillars */}
      <section className="mx-auto mt-16 max-w-wrap px-6 md:mt-24">
        <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-navy md:text-[40px]">Three ways we show up</h2>
        <div className="mt-9 grid border-t border-ink md:grid-cols-3">
          {pillars.map((p, i) => (
            <article
              key={p.name}
              className={`border-b border-rule py-6 md:border-b-0 md:pb-2 md:pt-7 ${i ? 'md:border-l md:pl-8' : ''} md:pr-8`}
            >
              <h3 className="font-display text-[22px] font-semibold leading-tight text-ink">{p.name}</h3>
              <p className="mt-2.5 leading-relaxed text-muted">
                <b className="text-ink">{p.line}</b> {p.body}
              </p>
              <div className="mt-5 flex items-baseline gap-3.5 border-t border-dashed border-rule-warm pt-4">
                <b className="flex-none font-serif text-[40px] font-semibold italic leading-none text-brand">{p.proof}</b>
                <span className="text-sm leading-snug text-muted">{p.proofNote}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Flagship: the page's one yellow block */}
      <section id="flagship" className="mx-auto mt-16 max-w-wrap scroll-mt-24 px-6 md:mt-24">
        <div className="flex flex-wrap items-center justify-between gap-10 rounded-panel bg-accent p-7 text-navy md:p-12">
          {flagship?.startsAt ? (
            <>
              <div>
                <h2 className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] md:text-[56px]">{flagship.title}</h2>
                <p className="mt-3.5 max-w-[34em] leading-relaxed">
                  Our next flagship: {fmtRange(flagship.startsAt, flagship.endsAt)} at {flagship.location}.
                  {flagship.slug.startsWith('13hacks') && ' Last year brought 91 attendees and 26 mentors.'}
                  {flagship.notOpenYet && ' Registration opens soon.'}
                </p>
              </div>
              <div className="flex flex-col items-start gap-4">
                <CountdownTiles startsAt={flagship.startsAt} serverNow={serverNow} title={flagship.title} />
                {flagship.notOpenYet ? (
                  <a href="#newsletter" data-track="flagship_notify_click" data-event-name={flagship.title} className={buttonClass('navy')}>
                    Get notified when it opens
                    <ArrowRight />
                  </a>
                ) : (
                  <Link href={flagship.registerPath ?? `/events/${flagship.slug}/register`} data-track="event_register_click" data-event-name={flagship.title} className={buttonClass('navy')}>
                    Register
                    <ArrowRight />
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <h2 className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] md:text-[56px]">Next flagship soon</h2>
                <p className="mt-3.5 max-w-[34em] leading-relaxed">
                  We announce dates once they are confirmed. Join the email list to hear first, or browse chapter events now.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a href="#newsletter" className={buttonClass('navy')}>Join the list</a>
                <Link href="/events" className={buttonClass('outline')}>See events</Link>
              </div>
            </>
          )}
        </div>
      </section>

      {/* What students said */}
      <section className="mx-auto mt-16 max-w-wrap px-6 md:mt-24">
        <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-navy md:text-[40px]">What students said</h2>
        <p className="mt-2.5 max-w-[40em] text-muted">Anonymous survey results from the USM Story Bank.</p>
        <div className="mt-8 grid items-start gap-7 md:grid-cols-[1.3fr_1fr] md:gap-14">
          <figure className="m-0">
            <blockquote className="m-0 font-serif text-[28px] font-medium italic leading-tight text-navy md:text-[38px]">
              “Ever since Camp Kudrat my life has changed. I started doing Kirtan Sohila before sleeping and let go of my anxiety pills. When my parents saw the change in me, they also started following the Sikh path.”
            </blockquote>
            <figcaption className="mt-4 text-sm text-muted">Camp Kudrat attendee</figcaption>
          </figure>
          <dl className="m-0 border-t border-ink">
            {voices.map((v) => (
              <div key={v.label} className="flex items-baseline gap-5 border-b border-rule py-[18px]">
                <dt className="text-[15px] leading-snug text-ink">
                  {v.label}
                  <small className="mt-1 block text-[13px] text-muted">{v.source}</small>
                </dt>
                <dd className="order-first m-0 flex-[0_0_112px] font-serif text-[40px] font-semibold italic leading-none text-brand">{v.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Kept from the previous homepage: internal links to the latest posts. */}
      <section className="mx-auto mt-16 max-w-wrap px-6 md:mt-24">
        <LatestPosts />
      </section>
    </>
  );
}
