import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import DataNotice from '@/components/dashboard/DataNotice';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import StatCard from '@/components/dashboard/StatCard';
import {
  GRANT_STAGES,
  dashboardDb,
  daysUntil,
  fmtDate,
  fmtMoney,
  grantTitle,
  isoDay,
  loadTasks,
  okContext,
  safe,
  type Grant,
} from '@/lib/dashboard';
import { loadChapterHealth } from '@/lib/dashboard-chapters';
import { healthTone } from '@/lib/ssa-health';

export default async function DashboardOverview() {
  const ctx = await okContext();
  if (!ctx) return null;
  const mine = ctx.role === 'sevadaar';
  const db = dashboardDb();

  let grantQuery = db.from('grants').select('*').order('deadline', { ascending: true, nullsFirst: false });
  if (mine) grantQuery = grantQuery.eq('owner_id', ctx.userId);

  const [grants, tasks, chapters, help] = await Promise.all([
    safe<Grant>(grantQuery),
    loadTasks(ctx),
    loadChapterHealth(),
    safe<{ id: string; ssa_id: string | null; category: string; description: string; status: string; created_at: string }>(
      db
        .from('help_requests')
        .select('id, ssa_id, category, description, status, created_at')
        .in('status', ['new', 'in_review', 'in_progress'])
        .order('created_at', { ascending: false })
    ),
  ]);

  const today = isoDay(0);
  const in60 = isoDay(60);
  const in7 = isoDay(7);

  const deadlines = grants.data
    .filter(g => g.deadline && g.deadline >= today && g.deadline <= in60)
    .filter(g => !['awarded', 'declined'].includes(g.stage ?? ''));
  const stageCounts = GRANT_STAGES.map(s => ({
    ...s,
    count: grants.data.filter(g => g.stage === s.key).length,
  }));
  const tasksDue = tasks.data.filter(
    t => t.due_date && t.due_date >= today && t.due_date <= in7 && t.status !== 'done'
  );
  const overdue = tasks.data.filter(t => t.due_date && t.due_date < today && t.status !== 'done').length;

  const scored = chapters.rows.filter(r => r.health.score !== null);
  const avg = scored.length
    ? Math.round(scored.reduce((n, r) => n + (r.health.score ?? 0), 0) / scored.length)
    : null;
  const tone = { good: 0, ok: 0, low: 0, none: 0 };
  chapters.rows.forEach(r => { tone[healthTone(r.health.score)] += 1; });
  const ssaNames = new Map(chapters.rows.map(r => [r.id, r.name]));

  const nothingYet = !grants.data.length && !tasks.data.length && !chapters.rows.length && !help.data.length;

  return (
    <>
      <PageHeader
        eyebrow={mine ? 'My work' : 'Director view'}
        title={mine ? `Welcome${ctx.name ? `, ${ctx.name}` : ''}` : 'Overview'}
        description={
          mine
            ? 'Grants and tasks you own, plus chapter health and open help requests.'
            : 'Everything moving across grants, projects and chapters.'
        }
      />
      <DataNotice errors={[grants.error, tasks.error, help.error, ...chapters.errors]} />

      {nothingYet ? (
        <EmptyState
          title="Nothing to show yet"
          body="Once grants, tasks, chapters and help requests exist in Supabase, they will summarise here."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Grant deadlines (60d)" value={deadlines.length} href="/dashboard/grants" />
            <StatCard
              label="Tasks due this week"
              value={tasksDue.length}
              hint={overdue ? `${overdue} overdue` : undefined}
              href="/dashboard/projects"
            />
            <StatCard
              label="Avg chapter health"
              value={avg === null ? '—' : avg}
              hint={`${chapters.rows.length} chapters`}
              href="/dashboard/chapters"
            />
            <StatCard label="Open help requests" value={help.data.length} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Grant deadlines, next 60 days" href="/dashboard/grants">
              {deadlines.length === 0 ? (
                <p className="text-sm text-teal-ink/60">No upcoming grant deadlines.</p>
              ) : (
                <ul className="divide-y divide-teal/10">
                  {deadlines.slice(0, 8).map(g => {
                    const d = daysUntil(g.deadline);
                    return (
                      <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                        <Link href={`/dashboard/grants/${g.id}`} className="min-w-0">
                          <p className="truncate text-sm font-semibold text-teal hover:text-gold-deep">{grantTitle(g)}</p>
                          <p className="text-xs text-teal-ink/60">{g.funder} · {fmtMoney(g.amount)}</p>
                        </Link>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-semibold">{fmtDate(g.deadline)}</p>
                          {d !== null && <Badge tone={d <= 14 ? 'warn' : 'neutral'}>{d}d</Badge>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Grants by stage" href="/dashboard/grants">
              <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {stageCounts.map(s => (
                  <li key={s.key} className="flex items-center justify-between border-b border-teal/10 py-2 text-sm">
                    <span>{s.label}</span>
                    <span className="font-display font-bold text-teal">{s.count}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Tasks due this week" href="/dashboard/projects">
              {tasksDue.length === 0 ? (
                <p className="text-sm text-teal-ink/60">Nothing due in the next 7 days.</p>
              ) : (
                <ul className="divide-y divide-teal/10">
                  {tasksDue.slice(0, 8).map(t => (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="truncate font-semibold text-teal-ink">{t.title ?? 'Untitled task'}</span>
                      <span className="shrink-0 text-xs text-teal-ink/60">{fmtDate(t.due_date)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="SSA health" href="/dashboard/chapters">
              <div className="grid grid-cols-4 gap-3 text-center">
                {[
                  ['Healthy', tone.good, 'good'],
                  ['Watch', tone.ok, 'warn'],
                  ['Needs help', tone.low, 'bad'],
                  ['No data', tone.none, 'neutral'],
                ].map(([label, n, t]) => (
                  <div key={label as string}>
                    <p className="font-display text-2xl font-bold text-teal">{n as number}</p>
                    <Badge tone={t as 'good' | 'warn' | 'bad' | 'neutral'}>{label as string}</Badge>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Open help requests" className="lg:col-span-2">
              {help.data.length === 0 ? (
                <p className="text-sm text-teal-ink/60">No open help requests.</p>
              ) : (
                <ul className="divide-y divide-teal/10">
                  {help.data.slice(0, 6).map(h => (
                    <li key={h.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-teal-ink">
                          {h.ssa_id ? ssaNames.get(h.ssa_id) ?? 'Chapter' : 'USM'} ·{' '}
                          <span className="capitalize">{h.category.replace('_', ' ')}</span>
                        </p>
                        <p className="line-clamp-1 text-xs text-teal-ink/60">{h.description}</p>
                      </div>
                      <Badge tone={h.status === 'new' ? 'gold' : 'neutral'}>{h.status.replace('_', ' ')}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
