import EmptyState from '@/components/EmptyState';
import Badge from '@/components/dashboard/Badge';
import ContentChangeActions from '@/components/dashboard/ContentChangeActions';
import DataNotice from '@/components/dashboard/DataNotice';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { dashboardDb, fmtDate, okContext, safe, type ContentChange } from '@/lib/dashboard';

type Helper = {
  id: string;
  slug: string | null;
  name: string | null;
  description: string | null;
  status: string | null;
};

export default async function AiPage() {
  const ctx = await okContext();
  if (!ctx) return null;
  const isDirector = ctx.role === 'director';

  const db = dashboardDb();
  const [helpers, queue] = await Promise.all([
    safe<Helper>(db.from('ai_helpers').select('*').order('name')),
    safe<ContentChange>(
      db
        .from('content_changes')
        .select('*')
        .eq('source', 'ai')
        .is('approved', null)
        .order('created_at', { ascending: false }),
    ),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="AI helpers"
        title="AI helpers & review queue"
        description="External AI agents propose content changes through the webhook. Nothing goes live until a Director approves it. Donor and email-list data is never shared with AI."
      />
      <DataNotice errors={[helpers.error, queue.error]} what="AI" />

      <Panel title="Helpers">
        {helpers.data.length === 0 ? (
          <EmptyState title="No AI helpers registered" body="Helpers are listed from the ai_helpers table." />
        ) : (
          <ul className="divide-y divide-teal/10">
            {helpers.data.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-display font-semibold text-teal">{h.name ?? 'Unnamed helper'}</p>
                  <p className="text-sm text-teal-ink/70">{h.description ?? '—'}</p>
                </div>
                <Badge tone={h.status === 'paused' ? 'neutral' : 'good'}>
                  {h.status ?? 'active'}
                </Badge>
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
            {queue.data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-teal-ink">
                    {c.notes ?? `${c.table_name}.${c.field_name}`}
                  </p>
                  <p className="mt-0.5 text-xs text-teal-ink/60">
                    {[c.table_name, c.field_name, fmtDate(c.created_at)].filter(Boolean).join(' · ')}
                  </p>
                  {c.after_json != null && (
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-mist/70 p-3 text-xs">
                      {typeof c.after_json === 'string'
                        ? c.after_json
                        : JSON.stringify(c.after_json, null, 2)}
                    </pre>
                  )}
                </div>
                {isDirector ? <ContentChangeActions id={c.id} /> : <Badge>Director review</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
