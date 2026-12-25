import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import { AskPageContext } from '@/components/portal/AskUsm';
import { metricsContext } from '@/lib/metrics-context';
import { OPS_DASHBOARD } from '@/lib/dashboards';
import { metricKeys, opsDimLabels } from '@/lib/dashboard-labels';
import { loadMetrics } from '@/lib/metrics-data';
import { okPortal, portalDb } from '@/lib/portal';
import { supabaseAdmin } from '@/lib/supabase-admin';

// Director-only command center. Headline numbers come from metric_snapshots via the
// ops dashboard spec; the panels below are logs (events, sync, Slack runs), never personal details.
export const dynamic = 'force-dynamic';

const TZ = 'America/New_York';
const DAY = 86_400_000;

const etDateTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const etDay = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });

async function loadLogs(now: Date) {
  const db = supabaseAdmin();
  const in30 = new Date(now.getTime() + 30 * DAY).toISOString();
  const [eventsR, sourcesR, flagsR, runsR] = await Promise.all([
    db.from('events').select('id, slug, title, starts_at, status').eq('is_current', true).neq('status', 'rejected')
      .gte('starts_at', now.toISOString()).lte('starts_at', in30).order('starts_at').limit(20),
    db.from('second_brain_sources').select('currency, last_synced_at').limit(10000),
    db.from('second_brain_review_flags').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    db.from('slack_rhythm_runs').select('id, job, status, dry_run, error, started_at').order('started_at', { ascending: false }).limit(20),
  ]);

  let brain: { byCurrency: Array<[string, number]>; latestSync: string | null } | null = null;
  if (!sourcesR.error) {
    const m = new Map<string, number>();
    let latestSync: string | null = null;
    for (const s of sourcesR.data ?? []) {
      m.set(s.currency ?? 'Unknown', (m.get(s.currency ?? 'Unknown') ?? 0) + 1);
      if (s.last_synced_at && (!latestSync || s.last_synced_at > latestSync)) latestSync = s.last_synced_at;
    }
    brain = { byCurrency: Array.from(m.entries()).sort((a, b) => b[1] - a[1]), latestSync };
  }

  return {
    events: eventsR.error ? null : ((eventsR.data ?? []) as any[]),
    brain,
    openFlags: flagsR.error || typeof flagsR.count !== 'number' ? null : flagsR.count,
    runs: runsR.error ? null : ((runsR.data ?? []) as any[]),
  };
}

const runTone = (s: string) => (s === 'sent' ? 'good' : s === 'error' ? 'bad' : s === 'dry_run' ? 'gold' : 'neutral');

export default async function CommandPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');

  const now = new Date();
  const [bundle, labels] = await Promise.all([
    loadMetrics(portalDb(), metricKeys(OPS_DASHBOARD)),
    opsDimLabels(),
  ]);
  let data: Awaited<ReturnType<typeof loadLogs>> | null = null;
  let loadError: string | null = null;
  try {
    // Service-role reads happen only here, after the director check above.
    data = await loadLogs(now);
  } catch (e) {
    loadError = e instanceof Error ? e.message : 'Could not load logs.';
  }

  return (
    <>
      <AskPageContext label="the operations numbers" text={`Operations dashboard:\n${metricsContext(OPS_DASHBOARD, bundle, labels)}`} />
      <PageHeader
        eyebrow="Command"
        title="Command center"
        description="Numbers from the metrics layer, each with its freshness and source. Open “Data” on any panel to see the rows behind it."
      />
      <DashboardRenderer spec={OPS_DASHBOARD} bundle={bundle} dimLabels={labels} canAct now={now.getTime()} />

      {loadError || !data ? (
        <p className="mt-6 text-sm text-amber-800">Logs unavailable: {loadError ?? 'service credentials missing'}.</p>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Upcoming events, next 30 days" href="/portal/chapters" hrefLabel="Chapters">
              {!data.events ? (
                <p className="text-sm text-teal-soft">unavailable</p>
              ) : !data.events.length ? (
                <p className="text-sm text-teal-soft">Nothing on the calendar.</p>
              ) : (
                <ul className="divide-y divide-teal/10 text-sm">
                  {data.events.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-semibold">{e.title}</span>
                        <span className="text-teal-soft"> · {etDay.format(new Date(e.starts_at))}</span>
                        {e.status === 'pending' && <> <Badge tone="warn">pending approval</Badge></>}
                      </span>
                      <span className="text-xs text-teal-soft">
                        {e.slug ? <a href={`/events/${e.slug}`} className="underline">event page</a> : 'no event page'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Second Brain health">
              <ul className="space-y-1.5 text-sm">
                <li className="flex justify-between gap-3">
                  <span>Sources by currency</span>
                  <span className="text-right font-semibold">
                    {data.brain ? data.brain.byCurrency.map(([c, n]) => `${c} ${n}`).join(' · ') || 'none' : 'unavailable'}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Open review flags</span>
                  <span className="font-semibold">{data.openFlags === null ? 'unavailable' : data.openFlags}</span>
                </li>
                <li className="flex justify-between">
                  <span>Latest sync</span>
                  <span className="font-semibold">
                    {data.brain?.latestSync ? `${etDateTime.format(new Date(data.brain.latestSync))} ET` : 'unavailable'}
                  </span>
                </li>
              </ul>
            </Panel>

            <Panel title="Slack rhythm runs (last 20)">
              {!data.runs ? (
                <p className="text-sm text-teal-soft">unavailable</p>
              ) : !data.runs.length ? (
                <p className="text-sm text-teal-soft">No runs yet.</p>
              ) : (
                <ul className="divide-y divide-teal/10 text-sm">
                  {data.runs.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span>
                        <span className="font-medium">{String(r.job).replace(/_/g, ' ')}</span>
                        <span className="text-teal-soft"> · {etDateTime.format(new Date(r.started_at))} ET</span>
                      </span>
                      <Badge tone={runTone(r.status)}>{r.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
