import Link from 'next/link';
import { getLeader } from '@/lib/ssa-auth';
import { HELP_CATEGORIES, HELP_STATUS_LABEL } from '@/lib/ssa-help';

const card = 'rounded-2xl border border-teal/10 bg-white p-6';

export default async function SSAHome() {
  const l = await getLeader();
  if (l.status !== 'ok') return null; // layout renders the notice

  const nowIso = new Date().toISOString();
  const [{ data: chapter }, { data: requests }, { count: upcoming }, { count: pendingChanges }] = await Promise.all([
    l.sb.from('ssas').select('name, school, city, state, status, tagline, meets_when, meets_where').eq('id', l.ssa.id).maybeSingle(),
    l.sb.from('help_requests').select('id, category, status, urgency, created_at').eq('ssa_id', l.ssa.id).order('created_at', { ascending: false }).limit(5),
    l.sb.from('events').select('id', { count: 'exact', head: true }).eq('ssa_id', l.ssa.id).gte('starts_at', nowIso),
    l.sb.from('content_changes').select('id', { count: 'exact', head: true }).eq('changed_by', l.userId).eq('table_name', 'chapter_page_content').is('approved', null),
  ]);

  const label = (v: string) => HELP_CATEGORIES.find((c) => c.value === v)?.label ?? v;
  const open = (requests ?? []).filter((r) => !['resolved', 'declined'].includes(r.status));
  const place = [chapter?.city, chapter?.state].filter(Boolean).join(', ');

  const links = [
    { href: '/ssa/help', title: 'Request help', body: 'Speakers, funding, event support.' },
    { href: '/ssa/events', title: 'Manage events', body: 'Add or edit your chapter calendar.' },
    { href: '/ssa/content', title: 'Edit page content', body: 'About, leaders, socials, join link.' },
    { href: '/ssa/ai', title: 'Message USM AI', body: 'Ask a question or leave a note.' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-teal">Welcome{l.fullName ? `, ${l.fullName.split(' ')[0]}` : ''}</h1>
        <p className="mt-1 text-teal-ink/70">Everything here applies to your chapter only.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <section className={`${card} md:col-span-2`}>
          <h2 className="font-display text-lg font-bold text-teal">Chapter summary</h2>
          <p className="mt-3 font-display text-xl font-semibold text-teal-ink">{chapter?.name ?? l.ssa.name}</p>
          <p className="text-teal-ink/70">{chapter?.school ?? l.ssa.school}{place && ` · ${place}`}</p>
          {chapter?.tagline && <p className="mt-2 text-teal-soft">{chapter.tagline}</p>}
          <dl className="mt-5 grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <Stat label="Page status" value={chapter?.status ?? l.ssa.status} />
            <Stat label="Upcoming events" value={String(upcoming ?? 0)} />
            <Stat label="Open help requests" value={String(open.length)} />
            <Stat label="Pending page edits" value={String(pendingChanges ?? 0)} />
          </dl>
          {(chapter?.meets_when || chapter?.meets_where) && (
            <p className="mt-5 text-sm text-teal-ink/70">
              Meets {[chapter.meets_when, chapter.meets_where].filter(Boolean).join(' · ')}
            </p>
          )}
          <Link href={`/ssa/${l.ssa.slug}`} className="mt-5 inline-block text-sm font-semibold text-teal underline decoration-gold decoration-2 underline-offset-4">
            View your public page
          </Link>
        </section>

        <section className={card}>
          <h2 className="font-display text-lg font-bold text-teal">Help requests</h2>
          {(requests ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-teal-ink/70">No requests yet. When you ask USM for help, you can track it here.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {(requests ?? []).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-teal-ink">{label(r.category)}</span>
                  <span className="rounded-full bg-mist px-3 py-1 text-xs font-semibold text-teal">{HELP_STATUS_LABEL[r.status] ?? r.status}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/ssa/help" className="mt-4 inline-block text-sm font-semibold text-teal underline decoration-gold decoration-2 underline-offset-4">
            {(requests ?? []).length ? 'See all / new request' : 'Make a request'}
          </Link>
        </section>
      </div>

      <section>
        <h2 className="font-display text-lg font-bold text-teal">Quick links</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {links.map((q) => (
            <Link key={q.href} href={q.href} className="rounded-2xl border border-teal/10 bg-white p-5 transition-colors hover:border-gold">
              <div className="font-display font-semibold text-teal">{q.title}</div>
              <div className="mt-1 text-sm text-teal-ink/70">{q.body}</div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-widest text-teal-soft">{label}</dt>
      <dd className="mt-1 font-display text-lg font-semibold capitalize text-teal-ink">{value}</dd>
    </div>
  );
}
