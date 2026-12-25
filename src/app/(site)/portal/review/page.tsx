import Link from 'next/link';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import ApprovalActions from '@/components/portal/ApprovalActions';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { loadNames } from '@/lib/work-data';
import { redirect } from 'next/navigation';

// One queue for every change that needs a yes before it goes live (migration 021 `approvals`):
// website block edits (site_edit), content_changes patches, Slack-staged website updates and
// CRM record merges (record_merge, migration 024). Posts are decided in /portal/drafts; those
// decisions (content_post, migration 032) only show in the history.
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
  decided_by: string | null;
  decided_at: string | null;
  applied_ref: { published_by?: string } | null;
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
  content_post: 'Post',
};
const kindLabel = (k: string) => KIND_LABEL[k] ?? k.replace(/_/g, ' ');

function title(a: ApprovalRow): string {
  const p = a.payload ?? {};
  if (a.kind === 'site_edit') return `${p.page_slug === 'home' ? 'Homepage' : '/' + p.page_slug} · ${p.section_key}`;
  if (a.kind === 'content_change') return `${p.table_name}.${p.field_name}`;
  if (a.kind === 'content_post') return `${p.title ?? 'Post'}${p.note ? `: ${p.note}` : ''}`;
  if (a.kind !== 'staged_update') return p.summary ?? kindLabel(a.kind);
  return [p.page, p.section].filter(Boolean).join(' › ') + (p.summary ? `: ${p.summary}` : '');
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

/**
 * decided_by is a profile id, 'portal:<id>' from this page, or a Slack user id from the bot. Names come
 * from profiles only: the payload is written by whoever asked for the change.
 */
const deciderId = (a: ApprovalRow) => a.decided_by?.replace(/^portal:/, '') ?? null;
const publisherId = (a: ApprovalRow) => a.applied_ref?.published_by ?? null;
const isUuid = (v: string | null) => !!v && /^[0-9a-f-]{36}$/i.test(v);
function decider(a: ApprovalRow, names: Record<string, string>): string {
  const id = deciderId(a);
  if (!id) return '';
  return names[id] ? ` by ${names[id]}` : isUuid(id) ? '' : ' in Slack';
}
/** Approving a Slack website update queues it. Someone then changes the site and marks it live. */
const isQueued = (a: ApprovalRow) => a.kind === 'staged_update' && a.status === 'approved';

const COLS = 'id, kind, target_ref, payload, diff, requested_by, reviewer_role, sikhi_signed_off_at, status, decided_by, decided_at, applied_ref, expires_at, created_at';

const needsSignoff = (a: ApprovalRow) => a.reviewer_role === 'sikhi' && !a.sikhi_signed_off_at;

export default async function ReviewPage({ searchParams }: { searchParams?: { focus?: string } }) {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  const isDirector = ctx.role === 'director';

  // Two reads, so a long history never pushes a waiting item off the page.
  const [waiting, past] = await Promise.all([
    safeQuery<ApprovalRow>(portalDb().from('approvals').select(COLS).in('status', ['pending', 'approved']).order('created_at', { ascending: false }).limit(100)),
    safeQuery<ApprovalRow>(portalDb().from('approvals').select(COLS).not('status', 'in', '(pending,approved)').order('created_at', { ascending: false }).limit(30)),
  ]);
  const error = waiting.error ?? past.error;
  const open = waiting.data.filter((a) => a.status === 'pending' || needsSignoff(a));
  const queued = waiting.data.filter((a) => isQueued(a) && !open.includes(a));
  const history = [...waiting.data.filter((a) => !open.includes(a) && !queued.includes(a)), ...past.data];
  const names = await loadNames([...queued, ...history].flatMap((a) => [deciderId(a), publisherId(a)]).filter(isUuid));

  return (
    <>
      <PageHeader
        title="Review"
        description="Website changes, record changes, dashboards and emails that wait for a yes. Anything about Gurbani or Sikhi needs a named Sikhi reviewer first."
        actions={isDirector ? <Link href="/portal/drafts" className="text-sm font-semibold text-brand hover:underline">Posts are approved in Drafts</Link> : undefined}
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
      {queued.length > 0 && (
        <Panel className="mt-6" title={`Approved, not on the site yet (${queued.length})`}>
          <p className="mb-2 max-w-[70ch] text-sm text-muted">Approving a website update from Slack does not change the site. Make the change, then mark it as live.</p>
          <ul className="divide-y divide-teal/10">
            {queued.map((a) => (
              <li key={a.id} id={a.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-teal-ink">{title(a)}</p>
                    <p className="text-xs text-teal-soft">Approved{decider(a, names)}{a.decided_at ? ` on ${fmtDate(a.decided_at)}` : ''}</p>
                  </div>
                  <ApprovalActions id={a.id} kind={a.kind} status={a.status} isDirector={isDirector} needsSignoff={needsSignoff(a)} canMarkLive={!a.payload?.target_table} />
                </div>
                <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-panel bg-mist/70 p-3 font-body text-sm">{preview(a.diff?.after)}</pre>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel className="mt-6" title="History">
        {!history.length ? (
          <p className="text-sm text-teal-soft">Approved, rejected, applied, reverted and expired items list here.</p>
        ) : (
          <ul className="divide-y divide-teal/10">
            {history.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{title(a)}</p>
                  <p className="text-xs text-teal-soft">
                    {kindLabel(a.kind)} · {a.kind === 'content_post' ? (a.status === 'rejected' ? 'changes requested' : 'approved') : a.status}{decider(a, names)}{names[publisherId(a) ?? ''] ? `, marked live by ${names[publisherId(a)!]}` : ''} · {fmtDate(a.decided_at || a.created_at)}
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
