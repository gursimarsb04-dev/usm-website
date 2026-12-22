import Link from 'next/link';
import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import SourceSetup, { DraftMetrics, type ExistingSource, SourceToggle } from '@/components/portal/SourceSetup';
import { fmtDate } from '@/lib/dashboard';
import { PACK_COUNTS, SOURCE_TEMPLATES } from '@/lib/pack-templates';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

type Run = { source_key: string; status: string; rows_synced: number; ran_at: string; errors: { problem?: string }[] | null };

export default async function SetupPage({ searchParams }: { searchParams?: { edit?: string } }) {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const db = portalDb();
  const [org, sources, runs, drafts] = await Promise.all([
    safeQuery<{ id: string; name: string; slug: string }>(db.from('orgs').select('id, name, slug').limit(1)),
    safeQuery<ExistingSource>(db.from('org_sources').select('key, kind, name, external_id, hint, config, active').order('name')),
    safeQuery<Run>(db.from('sync_runs').select('source_key, status, rows_synced, ran_at, errors').order('ran_at', { ascending: false }).limit(100)),
    safeQuery<{ key: string; label: string; status: string; source_kind: string; source_key: string | null }>(
      db.from('metric_definitions').select('key, label, status, source_kind, source_key').eq('status', 'draft').order('label')),
  ]);
  const last = new Map<string, Run>();
  for (const r of runs.data) if (!last.has(r.source_key)) last.set(r.source_key, r);
  const editing = sources.data.find((s) => s.key === searchParams?.edit) ?? null;
  const isUsm = org.data[0]?.id === '00000000-0000-4000-8000-000000000001';

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Setup"
        title={`Connect ${org.data[0]?.name ?? 'your organization'}'s data`}
        description="Point the portal at the Google Sheets and Notion databases you already use, and say which columns mean what. Nothing is copied by hand; the daily sync reads them and checks every row."
      />
      {sources.error && <p className="text-sm text-amber-800">Not set up yet (migrations 021 and 028). {sources.error}</p>}

      <Panel title="Connected sources">
        {!sources.data.length ? <p className="text-sm text-teal-soft">Nothing connected yet. Start below.</p> : (
          <ul className="divide-y divide-teal/10">
            {sources.data.map((s) => {
              const r = last.get(s.key);
              return (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-semibold text-teal-ink">{s.name} <span className="font-normal text-muted">({s.kind === 'sheet' ? 'Google Sheet' : 'Notion'}, {s.key})</span></p>
                    <p className="text-xs text-teal-soft">
                      {r ? <>Last sync {fmtDate(r.ran_at)}: {r.status === 'ok' ? `${r.rows_synced} rows, no problems` : r.status === 'warn' ? `${r.rows_synced} rows, ${r.errors?.length ?? 0} to fix` : `failed${r.errors?.[0]?.problem ? `: ${r.errors[0].problem}` : ''}`}</> : 'Not synced yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {!s.active && <Badge tone="warn">Paused</Badge>}
                    {r?.status === 'warn' && <Badge tone="gold">Needs fixes</Badge>}
                    {r?.status === 'error' && <Badge tone="bad">Failing</Badge>}
                    {s.kind === 'sheet' && <Link href={`/portal/setup?edit=${s.key}`} className="text-xs font-semibold text-teal underline">Edit columns</Link>}
                    <SourceToggle sourceKey={s.key} active={s.active} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title={editing ? `Edit ${editing.name}` : 'Connect a source'}>
        <SourceSetup key={editing?.key ?? 'new'} templates={SOURCE_TEMPLATES} existing={editing} />
        {editing && <Link href="/portal/setup" className="mt-3 inline-block text-xs text-teal underline">Connect a different source instead</Link>}
      </Panel>

      <Panel title="Draft metrics">
        <p className="mb-2 text-xs text-muted">
          A new organization starts from the template pack ({PACK_COUNTS.metrics} metrics, {PACK_COUNTS.dashboards} dashboard, {PACK_COUNTS.playbooks} playbooks, {PACK_COUNTS.alerts} alert rules), all off.
          Turning a metric on goes through <Link href="/portal/review" className="underline">Review</Link> like any other change.
        </p>
        <DraftMetrics rows={drafts.data} isUsm={isUsm} />
      </Panel>

      <Panel title="Then">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-teal-ink">
          <li>Approve the metrics you proposed in <Link href="/portal/review" className="underline">Review</Link>; their numbers appear after the next sync.</li>
          <li>Publish the dashboards you want under <Link href="/portal/dashboards" className="underline">Dashboards</Link>.</li>
          <li>Fill in <Link href="/portal/start" className="underline">Start here</Link> so new people know where things live.</li>
        </ol>
      </Panel>
    </div>
  );
}
