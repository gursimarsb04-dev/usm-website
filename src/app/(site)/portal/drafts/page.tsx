import { redirect } from 'next/navigation';
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import DraftsBoard from '@/components/portal/DraftsBoard';
import { isSikhiReviewer, okPortal, portalDb, safeQuery } from '@/lib/portal';
import { callPosts } from '@/lib/posts-server';
import { fmtAsOf } from '@/lib/metrics-format';
import { addDays, todayET } from '@/lib/work';

// The Content Calendar as a decision queue: approve, send back, edit, schedule, log results.
// Rows live in Notion; every change goes through usm-marketing and is logged with the person's name.
export const dynamic = 'force-dynamic';

const WINDOW_DAYS = 120;

export default async function DraftsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) redirect('/portal');
  if (ctx.role === 'sevadaar' && !(await isSikhiReviewer(ctx.userId))) redirect('/portal');

  const today = todayET();
  const from = addDays(today, -WINDOW_DAYS);
  const [list, log] = await Promise.all([
    callPosts({ action: 'list', from }),
    safeQuery<{ id: string; summary: string; created_at: string }>(
      portalDb().from('activity').select('id, summary, created_at').eq('subject_type', 'content_post').order('created_at', { ascending: false }).limit(10),
    ),
  ]);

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
                <span className="min-w-0 break-words">{a.summary}</span>
                <span className="text-xs text-muted">{fmtAsOf(a.created_at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
