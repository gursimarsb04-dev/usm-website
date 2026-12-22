import Link from 'next/link';
import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import KanbanBoard, { type KanbanColumn } from '@/components/dashboard/KanbanBoard';
import PageHeader from '@/components/dashboard/PageHeader';
import { fmtDate, fmtMoney, GRANT_STAGES } from '@/lib/dashboard';
import { label, PIPELINE_STAGES } from '@/lib/crm';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { todayET } from '@/lib/work';

export const dynamic = 'force-dynamic';

type Rec = { id: string; name: string; kind: string; tags: string[]; pipeline_stage: string | null; next_step: string | null; next_step_due: string | null; donor_id: string | null };

const VIEWS = [
  { key: 'relationships', label: 'Relationships' },
  { key: 'grants', label: 'Grants' },
  { key: 'donors', label: 'Donors', director: true },
] as const;

export default async function PipelinesPage({ searchParams }: { searchParams: { view?: string; tag?: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const isDirector = ctx.role === 'director';
  const views = VIEWS.filter((v) => !('director' in v) || isDirector);
  const view = views.find((v) => v.key === searchParams.view)?.key ?? 'relationships';
  const tag = searchParams.tag?.toLowerCase().replace(/[^a-z0-9_-]/g, '') || '';
  const today = todayET();
  const db = portalDb();

  let columns: KanbanColumn[] = [];
  let note = '';
  if (view === 'grants') {
    const { data } = await safeQuery<{ id: string; title: string; funder: string | null; stage: string; amount: number | null; deadline: string | null }>(
      db.from('grants').select('id, title, funder, stage, amount, deadline').eq('is_example', false).order('deadline', { ascending: true }),
    );
    columns = GRANT_STAGES.map((s) => ({
      key: s.key,
      label: s.label,
      cards: data.filter((g) => g.stage === s.key).map((g) => ({
        id: g.id, title: g.title, href: `/portal/grants/${g.id}`,
        meta: [g.funder, g.amount ? fmtMoney(g.amount) : null, g.deadline ? `Deadline ${fmtDate(g.deadline)}` : null],
      })),
    }));
    note = 'Grant stages are changed on each grant.';
  } else {
    const fields = 'id, name, kind, tags, pipeline_stage, next_step, next_step_due, donor_id';
    let pq = db.from('people').select(fields.replace('name', 'name:display_name')).not('pipeline_stage', 'is', null);
    let oq = db.from('organizations').select(fields).not('pipeline_stage', 'is', null);
    if (view === 'donors') { pq = pq.or('kind.eq.donor,donor_id.not.is.null'); oq = oq.or('kind.eq.funder,donor_id.not.is.null'); }
    if (tag) { pq = pq.contains('tags', [tag]); oq = oq.contains('tags', [tag]); }
    const [p, o] = await Promise.all([safeQuery<Rec>(pq.limit(500)), safeQuery<Rec>(oq.limit(500))]);
    const recs = [...p.data.map((r) => ({ ...r, type: 'person' })), ...o.data.map((r) => ({ ...r, type: 'organization' }))];
    columns = PIPELINE_STAGES.map((s) => ({
      key: s.key,
      label: s.label,
      cards: recs.filter((r) => r.pipeline_stage === s.key).map((r) => ({
        id: r.id,
        title: r.name,
        href: `${r.type === 'person' ? '/portal/people' : '/portal/orgs'}/${r.id}`,
        meta: [label(r.kind), r.next_step, r.next_step_due ? `Due ${fmtDate(r.next_step_due)}` : null],
        badge: r.next_step_due && r.next_step_due < today ? <Badge tone="bad">Overdue</Badge> : undefined,
      })),
    }));
    note = 'Records appear here once they have a pipeline stage. Use a tag (for example ?tag=sponsor) for a single pipeline such as sponsorships.';
  }

  return (
    <>
      <PageHeader eyebrow="Relationships" title="Pipelines" description={note} />
      <nav aria-label="Pipeline" className="mb-4 flex flex-wrap gap-2">
        {views.map((v) => (
          <Link key={v.key} href={`/portal/pipelines?view=${v.key}${tag ? `&tag=${tag}` : ''}`}
            aria-current={v.key === view ? 'page' : undefined}
            className={`rounded-btn px-3 py-1 text-xs font-semibold ${v.key === view ? 'bg-teal text-white' : 'bg-mist text-teal-ink'}`}>
            {v.label}
          </Link>
        ))}
        {tag && <Link href={`/portal/pipelines?view=${view}`} className="rounded-btn bg-gold/60 px-3 py-1 text-xs font-semibold text-teal-ink">#{tag} ✕</Link>}
      </nav>
      <KanbanBoard columns={columns} />
    </>
  );
}
