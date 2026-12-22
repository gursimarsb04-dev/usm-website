import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import AlertRuleControls from '@/components/portal/AlertRuleRow';
import { fmtDate } from '@/lib/dashboard';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

type Rule = { id: string; name: string; metric_key: string; op: string; threshold: number; message: string | null; active: boolean; last_firing: boolean; last_value: number | null; last_checked_at: string | null; last_fired_at: string | null };

export default async function AlertsPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const { data, error } = await safeQuery<Rule>(portalDb().from('alert_rules').select('*').order('name'));
  return (
    <>
      <Link href="/portal/admin" className="text-xs font-semibold text-teal-soft hover:text-brand">Admin</Link>
      <PageHeader
        eyebrow="Admin"
        title="Alerts"
        description="Checked hourly against the latest numbers. A rule posts one message to #leadership-pulse when it starts firing, not again until it clears. Rules start switched off."
      />
      {error ? <p className="text-sm text-amber-800">Not set up yet (migration 025). {error}</p> : (
        <ul className="divide-y divide-teal/10 rounded-panel border border-teal/10 bg-white">
          {data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-teal-ink">{r.name}</p>
                <p className="text-xs text-muted">
                  {r.metric_key} · {r.last_checked_at ? `last checked ${fmtDate(r.last_checked_at)}, value ${r.last_value ?? 'unavailable'}` : 'not checked yet'}
                  {r.last_firing ? ' · firing now' : ''}
                  {r.last_fired_at ? ` · last posted ${fmtDate(r.last_fired_at)}` : ''}
                </p>
              </div>
              <AlertRuleControls id={r.id} active={r.active} op={r.op} threshold={Number(r.threshold)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
