// Public per-chapter landing page (/ssa/<slug>). Deliberately light on USM
// branding: a small "part of United Sikh Movement" badge, then the chapter.
//
// Content, in order of precedence per field:
//   1. Supabase `chapter_page_content` (what the leader edits at /ssa/content)
//   2. the existing chapter data from getChapter(): claimed `ssas` row, then
//      the static `ssaFallbacks` roster + verified research
// so the page renders fully with an empty (or absent) database.
//
// Privacy: leaders are shown by NAME ONLY. No phone, email, or address for any
// person ever renders here (the chapter's own public contact email is allowed
// as a contact route, same as /ssas/<slug>).
//
// Note: a chapter whose slug equals a dashboard segment (help, events,
// content, ai) would be shadowed by /ssa/(portal)/*. No roster slug does.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getChapter, chapterHeading, type Chapter } from '@/lib/chapters';
import { getChapterPageContent } from '@/lib/ssa-page-content-server';
import { sanitizeLeaders, SOCIAL_KEYS, type Leader, type Socials } from '@/lib/ssa-page-content';
import { supabasePublic } from '@/lib/supabase-public';
import { pageMetadata } from '@/lib/seo';
import UpdatePagePanel from '@/components/ssa/UpdatePagePanel';

export const revalidate = 300;

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const c = await getChapter(params.slug);
  if (!c) return { title: 'Chapter not found' };
  return {
    // The full chapter page at /ssas/<slug> stays the canonical (indexed) one.
    ...pageMetadata({
      path: `/ssas/${c.slug}`,
      title: `${chapterHeading(c)}`,
      absoluteTitle: true,
      description: `${chapterHeading(c)}: a Sikh Student Association at ${c.school}. About the chapter, leaders, upcoming events, and how to join.`,
    }),
    robots: { index: false, follow: true },
  };
}

// Public pages show name, date, and location only; descriptions are internal.
type Ev = { id: string; title: string; starts_at: string; location: string | null };

async function upcomingEvents(c: Chapter): Promise<Ev[]> {
  if (!UUID.test(c.id)) return [];
  try {
    const { data } = await supabasePublic()
      .from('events')
      .select('id, title, starts_at, location')
      .eq('ssa_id', c.id)
      .eq('status', 'approved')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(8);
    return (data as Ev[]) ?? [];
  } catch {
    return [];
  }
}

const SOCIAL_LABEL: Record<string, string> = {
  instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', youtube: 'YouTube',
  tiktok: 'TikTok', x: 'X', discord: 'Discord', website: 'Website', linktree: 'Linktree',
};

function mergedSocials(c: Chapter, own: Socials): Socials {
  const out: Socials = { ...own };
  if (!out.instagram && c.instagram) out.instagram = c.instagram.url;
  return out;
}

function joinTarget(c: Chapter, ownJoin: string | null): { href: string; label: string } | null {
  if (ownJoin) return { href: ownJoin, label: 'Join the chapter' };
  const email = c.details?.contact_email || c.research.email?.address;
  if (email) return { href: `mailto:${email}`, label: 'Contact the chapter' };
  if (c.instagram) return { href: c.instagram.url, label: 'Message us on Instagram' };
  const link = c.research.links[0];
  if (link) return { href: link.url, label: 'See the official listing' };
  return null;
}

export default async function SSALandingPage({ params }: { params: { slug: string } }) {
  const c = await getChapter(params.slug);
  if (!c) notFound();

  const [content, events] = await Promise.all([getChapterPageContent(c.id), upcomingEvents(c)]);

  const about =
    content.about ??
    c.details?.description ??
    c.research.about[0]?.text ??
    c.bio ??
    null;
  const aboutSource = !content.about && !c.details?.description ? c.research.about[0] : null;

  const leaders: Leader[] = content.leaders.length
    ? content.leaders
    : sanitizeLeaders((c.details?.board_members ?? []).map((m) => ({ name: m.name, role: m.role })));

  const socials = mergedSocials(c, content.socials);
  const socialEntries = SOCIAL_KEYS.filter((k) => socials[k]).map((k) => ({ key: k, url: socials[k]! }));
  const join = joinTarget(c, content.join_url);
  const place = [c.city, c.state].filter(Boolean).join(', ');
  const meets = c.details?.meets_when
    ? `${c.details.meets_when}${c.details.meets_where ? `, ${c.details.meets_where}` : ''}`
    : null;

  return (
    <div className="bg-sand">
      <section className="bg-teal text-white">
        <div className="mx-auto max-w-wrap px-5 pb-12 pt-6 md:pb-16">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/85 transition-colors hover:border-gold hover:text-gold"
          >
            <span className="h-1.5 w-1.5 rotate-45 bg-gold" aria-hidden />
            Part of United Sikh Movement
          </Link>
          <p className="mt-10 font-display text-xs uppercase tracking-widest text-gold">Sikh Student Association</p>
          <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">{chapterHeading(c)}</h1>
          <p className="mt-3 text-lg text-white/80">
            {c.school}
            {place && <span className="text-white/60"> · {place}</span>}
          </p>
          {c.details?.tagline && <p className="mt-3 max-w-xl font-display text-xl text-gold">{c.details.tagline}</p>}
          {meets && <p className="mt-3 text-white/80">Meets {meets}</p>}
          {join && (
            <a
              href={join.href}
              {...(join.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="mt-7 inline-block rounded-full bg-gold px-7 py-3 font-display font-semibold text-teal-ink transition-colors hover:bg-gold-deep"
            >
              {join.label}
            </a>
          )}
        </div>
      </section>

      <div className="mx-auto grid max-w-wrap gap-6 px-5 py-12 md:grid-cols-3 md:py-16">
        <div className="space-y-6 md:col-span-2">
          <UpdatePagePanel slug={c.slug} />

          {about && (
            <Card title="About us">
              <p className="whitespace-pre-line text-lg leading-relaxed text-teal-ink/80">{about}</p>
              {aboutSource && (
                <p className="mt-3 text-sm text-teal-soft">
                  From{' '}
                  <a href={aboutSource.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-teal">
                    {aboutSource.sourceLabel}
                  </a>
                </p>
              )}
            </Card>
          )}

          <Card title="Upcoming events">
            {events.length === 0 ? (
              <p className="text-teal-ink/70">No events posted yet. Follow the chapter for updates.</p>
            ) : (
              <ul className="space-y-3">
                {events.map((ev) => {
                  const d = new Date(ev.starts_at);
                  return (
                    <li key={ev.id} className="flex gap-4 rounded-xl border border-teal/10 p-4">
                      <div className="w-14 shrink-0 rounded-xl bg-mist py-2 text-center">
                        <div className="font-display text-2xl font-bold leading-none text-teal">
                          {d.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'America/Los_Angeles' })}
                        </div>
                        <div className="mt-1 text-[11px] uppercase tracking-widest text-teal-soft">
                          {d.toLocaleDateString('en-US', { month: 'short', timeZone: 'America/Los_Angeles' })}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-teal-ink">{ev.title}</div>
                        {ev.location && <div className="text-sm text-teal-soft">{ev.location}</div>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          {leaders.length > 0 && (
            <Card title="Leaders">
              <ul className="space-y-2">
                {leaders.map((l, i) => (
                  <li key={`${l.name}-${i}`}>
                    <span className="font-semibold text-teal-ink">{l.name}</span>
                    {l.role && <span className="text-teal-soft"> · {l.role}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {socialEntries.length > 0 && (
            <Card title="Find us online">
              <ul className="space-y-2">
                {socialEntries.map((s) => (
                  <li key={s.key}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal underline decoration-gold underline-offset-4">
                      {SOCIAL_LABEL[s.key]}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="More">
            <Link href={`/ssas/${c.slug}`} className="font-semibold text-teal underline decoration-gold underline-offset-4">
              Full chapter page
            </Link>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-teal/10 bg-white p-6 md:p-7">
      <h2 className="mb-4 font-display text-xl font-bold text-teal">{title}</h2>
      {children}
    </section>
  );
}
