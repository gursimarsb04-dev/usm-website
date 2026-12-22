import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import GrantForm from '@/components/portal/GrantForm';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { GRANT_STAGES, fmtDate, grantTitle } from '@/lib/dashboard';

export default async function GrantDetailPage({ params }: { params: { id: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;

  const { data: grants } = await safeQuery(portalDb().from('grants').select('*').eq('id', params.id).limit(1));
  const grant = grants[0] as any;
  if (!grant) notFound();
  if (ctx.role === 'sevadaar' && grant.owner_id !== ctx.userId) redirect('/portal/grants');

  const [{ data: owners }, { data: history }] = await Promise.all([
    safeQuery<{ id: string; full_name: string | null }>(
      portalDb().from('profiles').select('id, full_name').in('role', ['director', 'usm_admin', 'sevadaar'])
    ),
    safeQuery(portalDb().from('grant_stage_history').select('*').eq('grant_id', params.id).order('changed_at', { ascending: false })),
  ]);

  const stage = GRANT_STAGES.find((s) => s.key === grant.stage);

  return (
    <>
      <Link href="/portal/grants" className="text-xs font-semibold text-teal-soft hover:text-brand">All grants
      </Link>
      <div className="mt-3" />
      <PageHeader
        eyebrow="Grant"
        title={grantTitle(grant)}
        actions={stage ? <Badge tone="gold">{stage.label}</Badge> : undefined}
      />
      {grant.organization_id && (
        <Link href={`/portal/orgs/${grant.organization_id}`} className="text-xs font-semibold text-teal underline">
          Funder record{grant.funder ? `: ${grant.funder}` : ''}
        </Link>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <GrantForm grant={grant} owners={owners} canEditOwner={ctx.role === 'director'} />
        </div>
        <Panel title="Stage history">
          {!history.length ? (
            <p className="text-sm text-teal-soft">No stage moves recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {history.map((h: any) => (
                <li key={h.id}>
                  <span className="font-semibold">{h.from_stage || '—'} → {h.to_stage}</span>
                  <span className="text-teal-soft"> · {fmtDate(h.changed_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
