import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import { validateSpec } from '@/lib/dashboard-spec';
import { fmtDate } from '@/lib/dashboard';
import { loadMetrics } from '@/lib/metrics-data';
import { hashShareToken, isShareToken, shareableMetrics, shareSpec } from '@/lib/share';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Shared dashboard', robots: { index: false, follow: false } };

// Read-only funder view. The service role reads one dashboard and only the metrics the link
// allows (public_safe, or listed by the director who made it). No CSV, no lineage, no actions.
export default async function SharePage({ params }: { params: { token: string } }) {
  if (!isShareToken(params.token) || !process.env.SUPABASE_SERVICE_ROLE_KEY) notFound();
  const db = supabaseAdmin();
  const { data: links } = await db.rpc('open_share_link', { p_token_hash: hashShareToken(params.token) });
  const link = (links ?? [])[0] as { dashboard_id: string; label: string; metric_keys: string[]; expires_at: string } | undefined;
  if (!link) notFound();
  const { data: d } = await db.from('dashboards').select('org_id, title, description, spec, status').eq('id', link.dashboard_id).maybeSingle();
  if (!d || d.status !== 'published') notFound();
  const v = validateSpec(d.spec);
  if (!v.ok) notFound();
  const { data: defs } = await db.from('metric_definitions').select('key, public_safe').eq('status', 'approved').eq('org_id', d.org_id)
    .in('key', v.spec.widgets.map((w) => w.metric));
  const allowed = shareableMetrics(v.spec, new Set((defs ?? []).filter((x) => x.public_safe).map((x) => x.key)), link.metric_keys ?? []);
  const spec = shareSpec(v.spec, allowed);
  const bundle = await loadMetrics(db, Array.from(allowed), d.org_id);
  bundle.verified = new Map();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-soft">United Sikh Movement · shared with {link.label}</p>
      <h1 className="mt-2 font-display text-3xl font-bold text-teal">{d.title}</h1>
      {(d.description ?? spec.description) && <p className="mt-2 max-w-2xl text-sm text-teal-soft">{d.description ?? spec.description}</p>}
      <div className="mt-8">
        {spec.widgets.length ? (
          <DashboardRenderer spec={spec} bundle={bundle} csvBase={null} showLineage={false} />
        ) : (
          <p className="text-sm text-teal-soft">Nothing on this dashboard is shared.</p>
        )}
      </div>
      <p className="mt-8 text-xs text-muted">Read-only link, valid until {fmtDate(link.expires_at)}. Each figure shows when it was last computed.</p>
    </div>
  );
}
