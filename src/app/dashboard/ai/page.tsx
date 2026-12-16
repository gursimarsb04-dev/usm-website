import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import ContentChangeActions from '@/components/dashboard/ContentChangeActions';
import DataNotice from '@/components/dashboard/DataNotice';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { dashboardDb, fmtDate, okContext, safe, type ContentChange } from '@/lib/dashboard';

type Helper = {
  id: string;
  name: string | null;
  description: string | null;
  active: boolean | null;
  last_run_at: string | null;
};

export default async function AiPage() {
  const ctx = await okContext();
  if (!ctx) return null;
  const isDirector = ctx.role === 'director';

  const db = dashboardDb();
  const [helpers, queue] = await Promise.all([
    safe<Helper>(db.from('ai_helpers').select('*').order('name')),
    safe<ContentChange>(
      db.from('content_changes').select('*').eq('source', 'ai').is('approved', null).order('created_at', { ascending: false })
    ),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="AI helpers"
        title="AI helpers & review queue"
        description="External AI agents propose content changes through the webhook. Nothing goes live until a Director approves it. Donor data is never shared with AI."
      />
      <DataNotice errors={[helpers.error, queue.error]} what="AI" />

      <Panel title="Helpers">
        {helpers.data.length === 0 ? (
          <EmptyState title="No AI helpers registered" body="Helpers are listed from the ai_helpers table." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {helpers.data.map(h => (
              <li key={h.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-display font-semibold text-teal">{h.name ?? 'Unnamed helper'}</p>
                  <p className="text-sm text-teal-ink/70">{h.description ?? '—'}</p>
                  <p className="mt-1 text-xs text-teal-ink/50">Last run: {fmtDate(h.last_run_at)}</p>
                </div>
                <Badge tone={h.active === false ? 'neutral' : 'good'}>{h.active === false ? 'Paused' : 'Active'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={`Proposed changes awaiting review (${queue.data.length})`} className="mt-6">
        {queue.data.length === 0 ? (
          <EmptyState title="Queue is clear" body="AI-proposed content changes show up here for approval." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {queue.data.map(c => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-teal-ink">{c.summary ?? 'Proposed change'}</p>
                  <p className="mt-0.5 text-xs text-teal-ink/60">
                    {[c.target_table, c.field, c.proposed_by && `by ${c.proposed_by}`, fmtDate(c.created_at)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {c.proposed_value && (
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-mist/70 p-3 text-xs">
                      {c.proposed_value}
                    </pre>
                  )}
                </div>
                {isDirector ? (
                  <ContentChangeActions id={c.id} />
                ) : (
                  <Badge>Director review</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
