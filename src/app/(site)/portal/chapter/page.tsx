import Link from 'next/link';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { redirect } from 'next/navigation';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import { chapterDashboard } from '@/lib/dashboards';
import { loadMetrics } from '@/lib/metrics-data';

export default async function ChapterHomePage() {
  const ctx = await okPortal(['ssa_leader']);
  if (!ctx?.ssa) redirect('/portal');

  const spec = chapterDashboard(ctx.ssa.id);
  const [{ data: events }, { data: help }, { data: allAnnouncements }, { data: page }, health] = await Promise.all([
    safeQuery(
      portalDb()
        .from('events')
        .select('id, title, starts_at, location')
        .eq('ssa_id', ctx.ssa.id)
        .gte('starts_at', new Date().toISOString())
        .order('starts_at')
        .limit(3)
    ),
    safeQuery(
      portalDb()
        .from('help_requests')
        .select('id, category, status, description')
        .eq('ssa_id', ctx.ssa.id)
        .neq('status', 'resolved')
        .order('created_at', { ascending: false })
        .limit(5)
    ),
    safeQuery(
      portalDb()
        .from('announcements')
        // '*' rather than naming `placement` keeps this working before migration 018.
        .select('*')
        .eq('published', true)
        .in('audience', ['public', 'ssa_leader'])
        .order('created_at', { ascending: false })
        .limit(10)
    ),
    safeQuery(
      portalDb()
        .from('chapter_page_content')
        .select('join_url, last_confirmed_at, leaders')
        .eq('ssa_id', ctx.ssa.id)
        .limit(1)
    ),
    loadMetrics(portalDb(), ['chapter_health']),
  ]);
  const parts = health.rows.get('chapter_health')?.find((r) => r.dims.ssa_id === ctx.ssa!.id)?.source_ref as
    | { events_90d?: number; member_count?: number | null; help_total?: number; help_handled?: number }
    | undefined;
  // Rows with a placement (e.g. the homepage hero caption) fill a site slot;
  // they aren't news for chapter leaders.
  const announcements = (allAnnouncements as any[]).filter((a) => !a.placement).slice(0, 3);

  const next = events[0] as any;
  const pageRow = page[0] as { join_url?: string | null; last_confirmed_at?: string | null; leaders?: unknown } | undefined;
  const lastConfirmed = pageRow?.last_confirmed_at ? new Date(pageRow.last_confirmed_at).getTime() : 0;
  const needsHandover = !lastConfirmed || Date.now() - lastConfirmed > 300 * 24 * 60 * 60 * 1000;

  return (
    <>
      <PageHeader
        eyebrow="Chapter home"
        title={ctx.ssa.name}
        description={`${ctx.ssa.school} · edit your page, events, and help requests from your phone.`}
      />

      {needsHandover ? (
        <Panel className="mt-6 border-gold/50 bg-gold/10" title="Is this still your board and links?">
          <p className="text-sm text-ink">
            Fall handover: confirm your board, join link, and socials so the public page stays accurate.
          </p>
          <Link href="/portal/chapter/my-page" className="mt-3 inline-block rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">
            Review my page
          </Link>
        </Panel>
      ) : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/portal/chapter/events" className="rounded-panel border border-teal/15 bg-white px-4 py-4 text-sm font-semibold text-teal shadow-sm transition-colors hover:border-teal/40">
          Add event
        </Link>
        <Link href="/portal/chapter/my-page#join" className="rounded-panel border border-teal/15 bg-white px-4 py-4 text-sm font-semibold text-teal shadow-sm transition-colors hover:border-teal/40">
          Update join link
        </Link>
        <Link href="/portal/chapter/my-page" className="rounded-panel border border-teal/15 bg-white px-4 py-4 text-sm font-semibold text-teal shadow-sm transition-colors hover:border-teal/40">
          Add photo
        </Link>
        <Link href="/portal/chapter/my-page" className="rounded-panel border border-teal/15 bg-white px-4 py-4 text-sm font-semibold text-teal shadow-sm transition-colors hover:border-teal/40">
          Update board
        </Link>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <DashboardRenderer spec={spec} bundle={health} />
        </div>
        {parts && (
          <Panel title="What goes into it" className="lg:col-span-2">
            <ul className="space-y-1.5 text-sm">
              <li className="flex justify-between"><span>Events in the last 90 days</span><span className="font-semibold">{parts.events_90d ?? 0} of 3</span></li>
              <li className="flex justify-between"><span>Members (latest Wrapped)</span><span className="font-semibold">{parts.member_count ?? 'not reported'}</span></li>
              <li className="flex justify-between"><span>Help requests followed up</span><span className="font-semibold">{parts.help_total ? `${parts.help_handled} of ${parts.help_total}` : 'none yet'}</span></li>
            </ul>
            <Link href="/portal/chapter/wrapped" className="mt-3 inline-block text-xs font-semibold text-teal underline">Submit your Wrapped numbers</Link>
          </Panel>
        )}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Panel title="Next event">
          {next ? (
            <>
              <p className="font-semibold">{next.title}</p>
              <p className="text-sm text-teal-soft">{fmtDate(next.starts_at)}{next.location ? ` · ${next.location}` : ''}</p>
              <Link href="/portal/chapter/events" className="mt-3 inline-block text-xs font-semibold text-teal underline">Manage events</Link>
            </>
          ) : (
            <>
              <p className="text-sm text-teal-soft">No upcoming events.</p>
              <Link href="/portal/chapter/events" className="mt-3 inline-block rounded-btn bg-teal px-3 py-1.5 text-xs font-semibold text-white">Add an event</Link>
            </>
          )}
        </Panel>
        <Panel title="Open help requests">
          {!help.length ? (
            <p className="text-sm text-teal-soft">None open. <Link className="underline" href="/portal/chapter/help">Request help</Link></p>
          ) : (
            <ul className="space-y-2 text-sm">
              {help.map((h: any) => (
                <li key={h.id}><span className="font-semibold">{h.category}</span> · {h.status}</li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel className="mt-6" title="From USM">
        {!announcements.length ? (
          <p className="text-sm text-teal-soft">No announcements right now.</p>
        ) : (
          <ul className="space-y-3">
            {announcements.map((a: any) => (
              <li key={a.id}>
                <p className="font-semibold">{a.title}</p>
                <p className="text-sm text-teal-soft">{a.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/portal/chapter/my-page" className="rounded-btn bg-teal px-4 py-2 text-sm font-semibold text-white">Edit my page</Link>
        <Link href="/portal/chapter/ask" className="rounded-btn border border-teal/20 px-4 py-2 text-sm font-semibold text-teal">Ask USM</Link>
        <Link href={`/ssas/${ctx.ssa.slug}`} className="rounded-btn border border-teal/20 px-4 py-2 text-sm font-semibold text-teal">View public page</Link>
      </div>
    </>
  );
}
