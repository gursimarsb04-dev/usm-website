import Link from 'next/link';
import Badge from '@/components/dashboard/Badge';
import DataTable from '@/components/dashboard/DataTable';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { MergeButton, RecordForm } from './CrmForms';
import { fmtDate } from '@/lib/dashboard';
import { BASE_PATH, daysSince, label, NAME_COL, ORG_KINDS, PERSON_KINDS, PIPELINE_STAGES, TABLE, type RecordType } from '@/lib/crm';
import { loadStaff } from '@/lib/crm-data';
import { portalDb, safeQuery } from '@/lib/portal';
import { todayET } from '@/lib/work';

type Row = {
  id: string; name: string; kind: string; tags: string[]; pipeline_stage: string | null; owner_id: string | null;
  last_contact_on: string | null; next_step: string | null; next_step_due: string | null; sensitivity: string;
};
export type ListParams = { q?: string; kind?: string; tag?: string; stage?: string; mine?: string; stale?: string };

export default async function CrmListView({
  type, params, userId, isDirector,
}: { type: RecordType; params: ListParams; userId: string; isDirector: boolean }) {
  const today = todayET();
  const nameCol = NAME_COL[type];
  let q = portalDb()
    .from(TABLE[type])
    .select(`id, name:${nameCol}, kind, tags, pipeline_stage, owner_id, last_contact_on, next_step, next_step_due, sensitivity`)
    .order(nameCol)
    .limit(500);
  const kinds: readonly string[] = type === 'person' ? PERSON_KINDS : ORG_KINDS;
  if (params.kind && kinds.includes(params.kind)) q = q.eq('kind', params.kind);
  if (params.stage && PIPELINE_STAGES.some((s) => s.key === params.stage)) q = q.eq('pipeline_stage', params.stage);
  if (params.tag) q = q.contains('tags', [params.tag.toLowerCase()]);
  if (params.mine) q = q.eq('owner_id', userId);
  if (params.q) q = q.ilike(nameCol, `%${params.q.replace(/[%_,()]/g, ' ').trim()}%`);
  const [{ data: rows, error }, staff, { data: dups }] = await Promise.all([
    safeQuery<Row>(q),
    loadStaff(),
    safeQuery<{ keep_id: string; drop_id: string; keep_name: string; drop_name: string; reason: string }>(
      portalDb().rpc('find_duplicates', { p_type: type }) as any,
    ),
  ]);
  const owners = new Map(staff.map((s) => [s.id, s.name]));
  const list = params.stale
    ? rows.filter((r) => { const d = daysSince(r.last_contact_on, today); return d === null || d > 90; })
    : rows;
  const plural = type === 'person' ? 'People' : 'Organizations';
  const base = BASE_PATH[type];
  const chip = (key: keyof ListParams, value: string, text: string) => {
    const on = params[key] === value;
    const next = new URLSearchParams(Object.entries({ ...params, [key]: on ? '' : value }).filter(([, v]) => v) as [string, string][]);
    return (
      <Link key={`${key}${value}`} href={`${base}${next.size ? `?${next}` : ''}`}
        className={`rounded-btn px-3 py-1 text-xs font-semibold ${on ? 'bg-teal text-white' : 'bg-mist text-teal-ink hover:bg-mist/70'}`}>
        {text}
      </Link>
    );
  };

  return (
    <>
      <PageHeader
        eyebrow="Relationships"
        title={plural}
        description={type === 'person'
          ? 'Mentors, speakers, partners, alumni and other contacts. Contact details are private to directors and each record’s owner.'
          : 'Funders, schools, gurdwaras, partners and other organizations, with their grants and contacts.'}
        actions={<Link href="/portal/pipelines" className="text-xs font-semibold text-teal underline">Pipelines</Link>}
      />
      <form className="mb-3 flex gap-2" action={base}>
        <input name="q" defaultValue={params.q} placeholder={`Search ${plural.toLowerCase()}`} aria-label="Search"
          className="w-full max-w-sm rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm" />
        <button className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">Search</button>
      </form>
      <div className="mb-6 flex flex-wrap gap-2">
        {chip('mine', '1', 'Mine')}
        {chip('stale', '1', 'No contact in 90 days')}
        {kinds.filter((k) => k !== 'donor' || isDirector).map((k) => chip('kind', k, label(k)))}
      </div>
      {error ? (
        <p className="rounded-panel bg-amber-50 p-4 text-sm text-amber-900">These records are not set up yet (migration 024). {error}</p>
      ) : !list.length ? (
        <p className="rounded-panel bg-mist/60 p-6 text-sm text-teal-soft">Nothing matches. Add the first one below.</p>
      ) : (
        <DataTable
          rows={list}
          rowKey={(r) => r.id}
          columns={[
            { header: 'Name', cell: (r) => (
              <span>
                <Link href={`${base}/${r.id}`} className="font-semibold text-teal hover:underline">{r.name}</Link>
                {r.sensitivity === 'director' && <span className="ml-2"><Badge tone="warn">Directors</Badge></span>}
                {r.tags.length > 0 && <span className="mt-1 block text-xs text-muted">{r.tags.map((t) => `#${t}`).join(' ')}</span>}
              </span>
            ) },
            { header: 'Kind', cell: (r) => label(r.kind) },
            { header: 'Stage', cell: (r) => PIPELINE_STAGES.find((s) => s.key === r.pipeline_stage)?.label ?? '—' },
            { header: 'Owner', cell: (r) => (r.owner_id ? owners.get(r.owner_id) ?? '—' : <span className="text-muted">Nobody</span>) },
            { header: 'Last contact', cell: (r) => (r.last_contact_on ? fmtDate(r.last_contact_on) : <span className="text-muted">Never</span>) },
            { header: 'Next step', cell: (r) => r.next_step ? (
              <span>
                {r.next_step}
                {r.next_step_due && (
                  <span className={`block text-xs ${r.next_step_due < today ? 'font-semibold text-red-700' : 'text-muted'}`}>
                    {r.next_step_due < today ? 'Overdue, ' : 'Due '}{fmtDate(r.next_step_due)}
                  </span>
                )}
              </span>
            ) : '—' },
          ]}
        />
      )}
      {dups.length > 0 && (
        <div className="mt-8">
          <Panel title="Possible duplicates">
            <ul className="space-y-2 text-sm">
              {dups.slice(0, 20).map((d) => (
                <li key={`${d.keep_id}${d.drop_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`${base}/${d.keep_id}`} className="text-teal hover:underline">{d.keep_name}</Link>
                  <span className="text-muted">and</span>
                  <Link href={`${base}/${d.drop_id}`} className="text-teal hover:underline">{d.drop_name}</Link>
                  <Badge>{d.reason}</Badge>
                  <MergeButton type={type} keep={d.keep_id} drop={d.drop_id} keepName={d.keep_name} dropName={d.drop_name} />
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">A merge waits in Review for a director, and can be undone there.</p>
          </Panel>
        </div>
      )}
      <div className="mt-8">
        <Panel title={`Add ${type === 'person' ? 'a person' : 'an organization'}`}>
          <RecordForm type={type} people={staff} isDirector={isDirector} create values={{ owner_id: userId }} />
        </Panel>
      </div>
    </>
  );
}
