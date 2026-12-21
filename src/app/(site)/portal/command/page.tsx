import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import StatCard from '@/components/dashboard/StatCard';
import { GRANT_STAGES } from '@/lib/ops-constants';
import { okPortal } from '@/lib/portal';
import { supabaseAdmin } from '@/lib/supabase-admin';

// Director-only command center: counts and run history, never personal details.
export const dynamic = 'force-dynamic';

type Count = number | null;
const TZ = 'America/New_York';
const DAY = 86_400_000;

const etDateTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const etDay = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
const etYmd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

const show = (n: Count) => (n === null ? 'unavailable' : String(n));

function daysUntil(ymd: string, now: Date) {
  return Math.round((Date.parse(ymd.slice(0, 10) + 'T00:00:00Z') - Date.parse(etYmd.format(now) + 'T00:00:00Z')) / DAY);
}

const INTAKE: Array<[string, string]> = [
  ['ssa_applications', 'SSA applications'],
  ['support_requests', 'Chapter support requests'],
  ['registrations', 'Event registrations'],
  ['network_signups', 'Network signups'],
  ['program_interest', 'Program interest'],
  ['affiliation_requests', 'Affiliation requests'],
  ['newsletter_subscribers', 'Newsletter subscribers'],
  ['form_responses', 'Form responses'],
];

type Db = ReturnType<typeof supabaseAdmin>;

async function count(db: Db, table: string, filter: (q: any) => any = (q) => q): Promise<Count> {
  try {
    const { count: n, error } = await filter(db.from(table).select('id', { count: 'exact' })).limit(1);
    return error || typeof n !== 'number' ? null : n;
  } catch {
    return null;
  }
}

async function load(now: Date) {
  const db = supabaseAdmin();
  const d7 = new Date(now.getTime() - 7 * DAY).toISOString();
  const d14 = new Date(now.getTime() - 14 * DAY).toISOString();
  const in30 = new Date(now.getTime() + 30 * DAY).toISOString();

  const [grantsR, eventsR, staged, intake, sourcesR, openFlags, runsR] = await Promise.all([
    db.from('grants').select('id, stage, deadline, deadline_needs_review, currency, pipeline_decision, is_placeholder, is_example'),
    db.from('events').select('id, slug, title, starts_at, status').eq('is_current', true).neq('status', 'rejected')
      .gte('starts_at', now.toISOString()).lte('starts_at', in30).order('starts_at').limit(20),
    Promise.all(['pending_approval', 'edit_requested', 'approved_queued', 'published'].map(async (s) =>
      [s, await count(db, 'staged_website_updates', (q) => q.eq('status', s))] as const)),
    Promise.all(INTAKE.map(async ([t, label]) => ({
      label,
      current: await count(db, t, (q) => q.gte('created_at', d7)),
      previous: await count(db, t, (q) => q.gte('created_at', d14).lt('created_at', d7)),
    }))),
    db.from('second_brain_sources').select('currency, last_synced_at').limit(10000),
    count(db, 'second_brain_review_flags', (q) => q.eq('status', 'open')),
    db.from('slack_rhythm_runs').select('id, job, status, dry_run, error, started_at').order('started_at', { ascending: false }).limit(20),
  ]);

  // Registrations per upcoming event: only the event_slug column is read.
  const slugs = (eventsR.data ?? []).map((e: any) => e.slug).filter(Boolean) as string[];
  let regBySlug: Map<string, number> | null = new Map();
  if (slugs.length) {
    const { data, error } = await db.from('registrations').select('event_slug').in('event_slug', slugs).limit(10000);
    if (error) regBySlug = null;
    else for (const r of data ?? []) regBySlug.set(r.event_slug, (regBySlug.get(r.event_slug) ?? 0) + 1);
  }

  let grants: { byStage: Array<[string, number]>; due14: number; unclear: number; total: number; placeholders: number } | null = null;
  if (!grantsR.error) {
    const all = (grantsR.data ?? []) as any[];
    const live = all.filter((g) => !g.is_placeholder && !g.is_example);
    const active = live.filter((g) => g.currency !== 'Outdated' && g.pipeline_decision !== 'skipped');
    grants = {
      total: live.length,
      placeholders: all.filter((g) => g.is_placeholder).length,
      byStage: GRANT_STAGES.map((s) => [s.label, live.filter((g) => g.stage === s.key).length] as [string, number]),
      due14: active.filter((g) => g.deadline && !['submitted', 'awarded', 'declined', 'reporting_due'].includes(g.stage))
        .filter((g) => {
          const n = daysUntil(g.deadline, now);
          return n >= 0 && n <= 14;
        }).length,
      unclear: active.filter((g) => g.deadline_needs_review && !['awarded', 'declined'].includes(g.stage)).length,
    };
  }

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
    grants,
    events: eventsR.error ? null : ((eventsR.data ?? []) as any[]),
    regBySlug,
    staged,
    intake,
    brain,
    openFlags,
    runs: runsR.error ? null : ((runsR.data ?? []) as any[]),
  };
}

function trend(cur: Count, prev: Count) {
  if (cur === null) return 'unavailable';
  if (prev === null) return `${cur} (prior week unavailable)`;
  const d = cur - prev;
  return `${cur} (prior week ${prev}, ${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)})`;
}

const runTone = (s: string) => (s === 'sent' ? 'good' : s === 'error' ? 'bad' : s === 'dry_run' ? 'gold' : 'neutral');

export default async function CommandPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');

  const now = new Date();
  let data: Awaited<ReturnType<typeof load>> | null = null;
  let loadError: string | null = null;
  try {
    // Service-role reads happen only here, after the director check above.
    data = await load(now);
  } catch (e) {
    loadError = e instanceof Error ? e.message : 'Could not load counts.';
  }

  return (
    <>
      <PageHeader
        eyebrow="Command"
        title="Command center"
        description={`Live counts as of ${etDateTime.format(now)} ET. Counts only, no personal details. "unavailable" means a query failed, not zero.`}
      />
      {loadError || !data ? (
        <p className="text-sm text-amber-800">Counts unavailable: {loadError ?? 'service credentials missing'}.</p>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Grants in pipeline" value={data.grants ? data.grants.total : 'unavailable'} hint="Excludes placeholder rows" href="/portal/grants" />
            <StatCard label="Grants due in 14 days" value={data.grants ? data.grants.due14 : 'unavailable'} href="/portal/grants" />
            <StatCard label="Unclear deadlines" value={data.grants ? data.grants.unclear : 'unavailable'} hint="Rolling, no year, or unclear wording" href="/portal/grants" />
            <StatCard label="Staged updates pending" value={show(data.staged.find(([s]) => s === 'pending_approval')?.[1] ?? null)} href="/portal/review" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Grants pipeline" href="/portal/grants" hrefLabel="Open grants">
              {!data.grants ? (
                <p className="text-sm text-teal-soft">unavailable</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 text-sm">
                  {data.grants.byStage.map(([label, n]) => (
                    <li key={label} className="flex justify-between rounded-btn bg-mist/50 px-3 py-1.5">
                      <span>{label}</span>
                      <span className="font-semibold">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
              {data.grants && data.grants.placeholders > 0 && (
                <p className="mt-3 text-xs text-teal-soft">{data.grants.placeholders} placeholder row(s) not counted.</p>
              )}
            </Panel>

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
                        {!e.slug ? 'no registration link' : data!.regBySlug === null ? 'registrations unavailable' : `${data!.regBySlug.get(e.slug) ?? 0} registrations`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Recent intake and forms, last 7 days" href="/portal/signups" hrefLabel="Sign-ups">
              <ul className="space-y-1.5 text-sm">
                {data.intake.map((l) => (
                  <li key={l.label} className="flex justify-between gap-3">
                    <span>{l.label}</span>
                    <span className="text-right font-semibold">{trend(l.current, l.previous)}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Staged website updates" href="/portal/review" hrefLabel="Review queue">
              <ul className="space-y-1.5 text-sm">
                {data.staged.map(([s, n]) => (
                  <li key={s} className="flex justify-between">
                    <span className="capitalize">{s.replace(/_/g, ' ')}</span>
                    <span className="font-semibold">{show(n)}</span>
                  </li>
                ))}
              </ul>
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
                  <span className="font-semibold">{show(data.openFlags)}</span>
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
