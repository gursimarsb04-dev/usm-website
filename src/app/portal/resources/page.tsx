
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export default async function ResourcesPage() {
  const ctx = await okPortal();
  if (!ctx) return null;

  const audience =
    ctx.role === 'director' ? ['director', 'sevadaar', 'ssa_leader', 'public']
    : ctx.role === 'sevadaar' ? ['sevadaar', 'public']
    : ['ssa_leader', 'public'];

  const { data, error } = await safeQuery(
    portalDb()
      .from('resources')
      .select('*')
      .in('audience', audience)
      .eq('is_current', true)
      .order('area')
      .order('title')
  );

  // Directors also see drafts
  const rows = ctx.role === 'director' ? data : data.filter((r: any) => r.status === 'published');

  return (
    <>
      <PageHeader
        eyebrow="Resources"
        title="Second Brain index"
        description="SOPs and docs by role. Links only — open Notion/Drive for the full text."
      />
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      <Panel className="mt-6" title={`${rows.length} resources`}>
        {!rows.length ? (
          <EmptyState
            title="No resources yet"
            body="Seed EXAMPLE SOPs or sync the Notion index (Phase 2 schedules n8n)."
          />
        ) : (
          <ul className="divide-y divide-teal/10">
            {rows.map((r: any) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-teal-ink">{r.title}</p>
                  <p className="text-sm text-teal-soft">{r.summary}</p>
                  <p className="mt-1 text-xs text-teal-soft">{r.area} · {r.audience}</p>
                </div>
                <div className="flex items-center gap-2">
                  {r.status !== 'published' && <Badge>{r.status}</Badge>}
                  {r.notion_url ? (
                    <a href={r.notion_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-teal underline">Open Notion</a>
                  ) : r.drive_url ? (
                    <a href={r.drive_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-teal underline">Open Drive</a>
                  ) : (
                    <span className="text-xs text-teal-soft">Link pending</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
