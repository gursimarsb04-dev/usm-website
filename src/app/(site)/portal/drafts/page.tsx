import { redirect } from 'next/navigation';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import DraftsBoard from '@/components/portal/DraftsBoard';
import { isSikhiReviewer, okPortal, portalDb, safeQuery } from '@/lib/portal';
import { callPosts } from '@/lib/posts-server';
import { fmtAsOf } from '@/lib/metrics-format';
import { loadNames } from '@/lib/work-data';
import { addDays, todayPT } from '@/lib/work';

// The Content Calendar as a decision queue: approve, send back, edit, schedule, log results.
// Rows live in Notion; every change goes through usm-marketing and is logged with the person's name.
export const dynamic = 'force-dynamic';

const WINDOW_DAYS = 120;

export default async function DraftsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  if (ctx.role === 'sevadaar' && !(await isSikhiReviewer(ctx.userId))) redirect('/portal');

  const today = todayPT();
  const from = addDays(today, -WINDOW_DAYS);
  const [list, log] = await Promise.all([
    callPosts({ action: 'list', from }),
    // RLS: directors see every change, Sikhi reviewers the ones on gated posts, other staff none.
    safeQuery<{ id: string; actor_id: string; summary: string; note: string | null; state: string; created_at: string }>(
      portalDb().from('content_post_changes').select('id, actor_id, summary, note, state, created_at').not('summary', 'is', null).neq('state', 'failed').order('created_at', { ascending: false }).limit(10),
    ),
  ]);
  const names = await loadNames(log.data.map((a) => a.actor_id));

  return (
    <>
      <PageHeader
        title="Drafts"
        description={ctx.role === 'director'
          ? 'Every post in the Notion Content Calendar, from draft to results. Approving here changes the row in Notion. Nothing publishes itself: you still post it.'
          : 'Posts that need Sikhi review. Approve them, or say what should change.'}
      />
      {list.ok ? (
        <DraftsBoard initial={list.data} today={today} loadedFrom={from} />
      ) : (
        <EmptyState title="The drafts could not load" body={list.error} actionLabel="Try again" actionHref="/portal/drafts" />
      )}
      {log.data.length > 0 && (
        <Panel className="mt-10" title="Recent changes">
          <ul className="divide-y divide-rule text-sm">
            {log.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="min-w-0 break-words">{names[a.actor_id] ?? 'Someone'} {a.summary}{a.note ? `: ${a.note}` : ''}{a.state === 'done' ? '' : ' (not confirmed in Notion)'}</span>
                <span className="text-xs text-muted">{fmtAsOf(a.created_at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
