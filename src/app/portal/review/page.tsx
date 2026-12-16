
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import ReviewActions from '@/components/portal/ReviewActions';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { redirect } from 'next/navigation';

function preview(v: unknown) {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

export default async function ReviewPage({ searchParams }: { searchParams?: { focus?: string } }) {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');

  const { data, error } = await safeQuery(
    portalDb()
      .from('content_changes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40)
  );

  const pending = data.filter((c: any) => c.status === 'pending' || c.approved == null);
  const history = data.filter((c: any) => c.status !== 'pending' && c.approved != null);

  return (
    <>
      <PageHeader
        eyebrow="Review"
        title="Content changes"
        description="AI proposals and chapter page-update requests. Approve applies the patch; applied rows can be reverted."
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <Panel className="mt-6" title={`Pending (${pending.length})`}>
        {!pending.length ? (
          <EmptyState title="Nothing to review" body="When leaders or AI propose changes, they appear here." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {pending.map((c: any) => (
              <li key={c.id} id={c.id} className={`py-4 ${searchParams?.focus === c.id ? 'bg-gold/10 -mx-4 px-4 rounded-xl' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-teal-ink">{c.table_name}.{c.field_name}</p>
                    <p className="text-xs text-teal-soft">{fmtDate(c.created_at)} · source {c.source}{c.notes ? ` · ${c.notes}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={c.source === 'ai' ? 'gold' : 'neutral'}>{c.source}</Badge>
                    <ReviewActions id={c.id} status={c.status || 'pending'} />
                  </div>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <pre className="overflow-auto rounded-xl bg-mist/70 p-3 text-[11px]">{preview(c.before_json)}</pre>
                  <pre className="overflow-auto rounded-xl bg-mist/70 p-3 text-[11px]">{preview(c.after_json)}</pre>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="mt-6" title="History">
        {!history.length ? (
          <p className="text-sm text-teal-soft">Approved, rejected, applied, and reverted changes will list here.</p>
        ) : (
          <ul className="divide-y divide-teal/10">
            {history.slice(0, 20).map((c: any) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{c.table_name}.{c.field_name}</p>
                  <p className="text-xs text-teal-soft">{c.status} · {fmtDate(c.applied_at || c.approved_at || c.created_at)}</p>
                </div>
                <ReviewActions id={c.id} status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
