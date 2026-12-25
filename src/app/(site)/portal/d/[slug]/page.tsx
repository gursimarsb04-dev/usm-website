import { notFound, redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { DashboardStatusActions, RevokeLinkButton, ShareLinkForm } from '@/components/portal/DashboardControls';
import { AskPageContext } from '@/components/portal/AskUsm';
import { metricsContext } from '@/lib/metrics-context';
import { fmtDate } from '@/lib/dashboard';
import { metricKeys, opsDimLabels } from '@/lib/dashboard-labels';
import { DASHBOARD_AUDIENCES, isSlug, needsApproval } from '@/lib/dashboard-slug';
import { validateSpec } from '@/lib/dashboard-spec';
import { loadMetrics } from '@/lib/metrics-data';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ params }: { params: { slug: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  if (!isSlug(params.slug)) notFound();
  const isDirector = ctx.role === 'director';
  const db = portalDb();
  // RLS: published for staff; drafts and pending for their owner and directors.
  const { data: d } = await db.from('dashboards').select('id, title, description, audience, status, owner_id, spec, version').eq('slug', params.slug).maybeSingle();
  if (!d) notFound();
  const v = validateSpec(d.spec);
  if (!v.ok) {
    return <PageHeader eyebrow="Dashboard" title={d.title} description={`This dashboard's spec is invalid: ${v.errors.join('; ')}`} />;
  }
  const [bundle, labels, links] = await Promise.all([
    loadMetrics(db, metricKeys(v.spec)),
    opsDimLabels(),
    isDirector
      ? safeQuery<{ id: string; label: string; expires_at: string; revoked_at: string | null; view_count: number; last_viewed_at: string | null }>(
          db.from('share_links').select('id, label, expires_at, revoked_at, view_count, last_viewed_at').eq('dashboard_id', d.id).order('created_at', { ascending: false }))
      : Promise.resolve({ data: [], error: null }),
  ]);
  const shareable = ['funder', 'public'].includes(d.audience) && d.status === 'published';
  return (
    <>
      <AskPageContext label="this dashboard's numbers" text={`Dashboard "${d.title}":\n${metricsContext(v.spec, bundle, labels)}`} />
      <PageHeader
        eyebrow={`Dashboard · ${DASHBOARD_AUDIENCES.find((a) => a.key === d.audience)?.label ?? d.audience}`}
        title={d.title}
        description={d.description ?? v.spec.description}
        actions={<Badge tone={d.status === 'published' ? 'good' : d.status === 'pending' ? 'warn' : 'neutral'}>{d.status === 'published' ? `Published v${d.version}` : `${d.status} (preview)`}</Badge>}
      />
      <div className="mb-6">
        <DashboardStatusActions id={d.id} status={d.status} needsApproval={needsApproval(d.audience)} isDirector={isDirector} isOwner={d.owner_id === ctx.userId} />
      </div>
      <DashboardRenderer spec={v.spec} bundle={bundle} dimLabels={labels} canAct={isDirector} />
      {isDirector && shareable && (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <Panel title="Share with a funder">
            <ShareLinkForm
              dashboardId={d.id}
              metrics={Array.from(bundle.defs.values()).map((m) => ({ key: m.key, label: m.label, publicSafe: m.public_safe }))}
            />
          </Panel>
          <Panel title="Links">
            {!links.data.length ? <p className="text-sm text-teal-soft">No links yet.</p> : (
              <ul className="divide-y divide-teal/10 text-sm">
                {links.data.map((l) => {
                  const live = !l.revoked_at && new Date(l.expires_at).getTime() > Date.now();
                  return (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-semibold">{l.label}</span>
                        <span className="block text-xs text-muted">
                          {l.revoked_at ? 'Revoked' : live ? `Expires ${fmtDate(l.expires_at)}` : 'Expired'} · {l.view_count} view{l.view_count === 1 ? '' : 's'}
                          {l.last_viewed_at ? `, last ${fmtDate(l.last_viewed_at)}` : ''}
                        </span>
                      </span>
                      {live && <RevokeLinkButton id={l.id} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      )}
      {isDirector && !shareable && ['funder', 'public'].includes(d.audience) && (
        <p className="mt-6 text-xs text-muted">Share links open once this dashboard is published.</p>
      )}
    </>
  );
}
