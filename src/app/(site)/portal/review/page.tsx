import Link from 'next/link';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import ApprovalActions from '@/components/portal/ApprovalActions';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { redirect } from 'next/navigation';

// One queue for every change that needs a yes before it goes live (migration 021 `approvals`):
// website block edits (site_edit), content_changes patches, Slack-staged website updates and
// CRM record merges (record_merge, migration 024).
// Directors see everything; a named Sikhi reviewer sees the items waiting on their sign-off
// (row-level security decides, not this page).

interface ApprovalRow {
  id: string;
  kind: string;
  target_ref: { id?: string } | null;
  payload: Record<string, any>;
  diff: { before?: unknown; after?: unknown } | null;
  requested_by: string | null;
  reviewer_role: 'director' | 'sikhi';
  sikhi_signed_off_at: string | null;
  status: string;
  decided_at: string | null;
  expires_at: string | null;
  created_at: string;
}

const KIND_LABEL: Record<string, string> = {
  site_edit: 'Website block',
  content_change: 'Content change',
  staged_update: 'Slack website update',
  record_merge: 'Record merge',
  record_change: 'Record change',
  grant_stage: 'Grant stage',
  metric: 'Metric definition',
  dashboard: 'Dashboard',
  email_draft: 'Email draft',
  task_create: 'New tasks',
  skill_change: 'Agent skill',
};
const kindLabel = (k: string) => KIND_LABEL[k] ?? k.replace(/_/g, ' ');

function title(a: ApprovalRow): string {
  const p = a.payload ?? {};
  if (a.kind === 'site_edit') return `${p.page_slug === 'home' ? 'Homepage' : '/' + p.page_slug} · ${p.section_key}`;
  if (a.kind === 'content_change') return `${p.table_name}.${p.field_name}`;
  if (a.kind !== 'staged_update') return p.summary ?? kindLabel(a.kind);
  return [p.page, p.section].filter(Boolean).join(' › ') + (p.summary ? ` — ${p.summary}` : '');
}

function preview(v: unknown) {
  if (v === null || v === undefined) return '(nothing yet)';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

const needsSignoff = (a: ApprovalRow) => a.reviewer_role === 'sikhi' && !a.sikhi_signed_off_at;

export default async function ReviewPage({ searchParams }: { searchParams?: { focus?: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const isDirector = ctx.role === 'director';

  const { data, error } = await safeQuery<ApprovalRow>(
    portalDb()
      .from('approvals')
      .select('id, kind, target_ref, payload, diff, requested_by, reviewer_role, sikhi_signed_off_at, status, decided_at, expires_at, created_at')
      .order('created_at', { ascending: false })
      .limit(80),
  );

  const open = data.filter((a) => a.status === 'pending' || (a.status === 'approved' && needsSignoff(a)));
  const history = data.filter((a) => !open.includes(a));

  return (
    <>
      <PageHeader
        eyebrow="Review"
        title="Approvals"
        description="Website edits, Slack-staged updates, record changes and merges, grant stages, metrics, dashboards and email drafts in one queue. Approve applies the change; applied website and content edits can be reverted. Gurbani and Sikhi content needs a named Sikhi reviewer's sign-off first."
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <Panel className="mt-6" title={`Waiting (${open.length})`}>
        {!open.length ? (
          <EmptyState title="Nothing to review" body="When someone proposes a change, it appears here." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {open.map((a) => (
              <li key={a.id} id={a.id} className={`py-4 ${searchParams?.focus && [a.id, a.target_ref?.id].includes(searchParams.focus) ? 'bg-gold/10 -mx-4 px-4 rounded-xl' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-teal-ink">{title(a)}</p>
                    {a.kind === 'dashboard' && a.payload?.slug && (
                      <Link href={`/portal/d/${a.payload.slug}?preview=1`} className="text-xs font-semibold text-teal underline">Preview the dashboard</Link>
                    )}
                    <p className="text-xs text-teal-soft">
                      {fmtDate(a.created_at)} · {kindLabel(a.kind)}
                      {a.status === 'approved' ? ' · approved, waiting on sign-off to go live' : ''}
                      {a.expires_at ? ` · expires ${fmtDate(a.expires_at)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {needsSignoff(a) && <Badge tone="warn">Sikhi review needed</Badge>}
                    {a.reviewer_role === 'sikhi' && !needsSignoff(a) && <Badge tone="good">Sikhi review signed off</Badge>}
                    <ApprovalActions id={a.id} kind={a.kind} status={a.status} isDirector={isDirector} needsSignoff={needsSignoff(a)} />
                  </div>
                </div>
                {a.kind === 'record_merge' ? (
                  <div className="mt-3 rounded-xl bg-mist/70 p-3 text-sm">
                    <p>
                      Keep{' '}
                      <Link className="font-semibold text-teal underline" href={`${a.payload.type === 'person' ? '/portal/people' : '/portal/orgs'}/${a.payload.keep}`}>{a.payload.keep_name}</Link>
                      {' '}and fold{' '}
                      <Link className="font-semibold text-teal underline" href={`${a.payload.type === 'person' ? '/portal/people' : '/portal/orgs'}/${a.payload.drop}`}>{a.payload.drop_name}</Link>
                      {' '}into it: links, timeline and grants move; blank fields are filled; tags are combined. Revert puts both back.
                    </p>
                    {a.payload.reason && <p className="mt-1 text-xs text-teal-soft">Reason: {a.payload.reason}</p>}
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-teal-soft">Now</p>
                      <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-mist/70 p-3 text-[11px]">{preview(a.diff?.before)}</pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-teal-soft">Proposed</p>
                      <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-mist/70 p-3 text-[11px]">{preview(a.diff?.after)}</pre>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="mt-6" title="History">
        {!history.length ? (
          <p className="text-sm text-teal-soft">Approved, rejected, applied, reverted and expired items list here.</p>
        ) : (
          <ul className="divide-y divide-teal/10">
            {history.slice(0, 30).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{title(a)}</p>
                  <p className="text-xs text-teal-soft">
                    {kindLabel(a.kind)} · {a.status} · {fmtDate(a.decided_at || a.created_at)}
                  </p>
                </div>
                <ApprovalActions id={a.id} kind={a.kind} status={a.status} isDirector={isDirector} needsSignoff={false} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
