import Link from 'next/link';
import { redirect } from 'next/navigation';
import Badge from '@/components/dashboard/Badge';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import { okPortal, portalDb, safeQuery, type PortalRole } from '@/lib/portal';

export const dynamic = 'force-dynamic';

// First-week guide per role. Steps point at real pages; "where things live" is the
// source_registry table (migration 024), which directors keep current.
const STEPS: Record<PortalRole, { title: string; body: string; href: string }[]> = {
  director: [
    { title: 'Check the operations view', body: 'Every number with its source and freshness, plus gaps to fix.', href: '/portal/command' },
    { title: 'Clear the review queue', body: 'Website edits, record changes, merges and dashboards waiting on you.', href: '/portal/review' },
    { title: 'Turn on the alerts you want', body: 'Rules start switched off. Each posts once when it starts firing.', href: '/portal/admin/alerts' },
    { title: 'Name owners for where things live', body: 'The list below has no owners yet.', href: '/portal/start#sources' },
    { title: 'Publish a playbook', body: 'Confirm the suggested offsets, then publish.', href: '/portal/playbooks' },
  ],
  sevadaar: [
    { title: 'Open My week', body: 'Your tasks, deadlines and anything waiting on you.', href: '/portal/me' },
    { title: 'Find your projects', body: 'Board, calendar and list views of the work you are part of.', href: '/portal/projects' },
    { title: 'Look up a contact', body: 'People and organizations, with the history of who talked to whom.', href: '/portal/people' },
    { title: 'Start from a playbook', body: 'Plan an event or a grant with dated steps in one click.', href: '/portal/playbooks' },
    { title: 'Ask in Slack', body: 'Mention @USM Second Brain for documents and answers with sources.', href: '/portal/resources' },
  ],
  ssa_leader: [
    { title: 'See your chapter home', body: 'Your chapter health and what goes into it.', href: '/portal/chapter' },
    { title: 'Add your next event', body: 'Events you add appear on the USM calendar after review.', href: '/portal/chapter/events' },
    { title: 'Start a plan', body: 'Chapter playbooks turn an event date into a dated checklist.', href: '/portal/chapter/plans' },
    { title: 'Update your page', body: 'Your chapter page on the USM site.', href: '/portal/chapter/my-page' },
    { title: 'Ask USM for help', body: 'Speakers, funding and resources.', href: '/portal/chapter/help' },
  ],
};

const SYSTEM: Record<string, string> = {
  portal: 'Portal', google_sheet: 'Google Sheet', google_drive: 'Google Drive', notion: 'Notion',
  mailchimp: 'Mailchimp', sanity: 'Website CMS', slack: 'Slack', other: 'Other',
};

export default async function StartPage() {
  const ctx = await okPortal(['director', 'sevadaar', 'ssa_leader']);
  if (!ctx) redirect('/portal');
  // RLS: leaders see chapter-audience rows only.
  const { data: sources, error } = await safeQuery<{ id: string; topic: string; description: string | null; system: string; location: string | null; owner_id: string | null }>(
    portalDb().from('source_registry').select('id, topic, description, system, location, owner_id').order('topic'),
  );
  const steps = STEPS[ctx.role];
  return (
    <>
      <PageHeader
        eyebrow="Start here"
        title={`Welcome${ctx.name ? `, ${ctx.name.split(' ')[0]}` : ''}`}
        description="Five things to do in your first week, and where every kind of information lives."
      />
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.href + i}>
            <Link href={s.href} className="block h-full rounded-panel border border-teal/10 bg-white p-5 hover:border-brand">
              <span className="text-xs font-semibold text-teal-soft">Step {i + 1}</span>
              <p className="mt-1 font-display font-semibold text-teal-ink">{s.title}</p>
              <p className="mt-1 text-sm text-teal-soft">{s.body}</p>
            </Link>
          </li>
        ))}
      </ol>
      <div id="sources" className="mt-10">
        <Panel title="Where things live">
          {error ? <p className="text-sm text-amber-800">Not set up yet (migration 024).</p> : !sources.length ? (
            <p className="text-sm text-teal-soft">Nothing listed yet.</p>
          ) : (
            <ul className="divide-y divide-teal/10 text-sm">
              {sources.map((s) => {
                const external = s.location?.startsWith('http');
                return (
                  <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                    <span>
                      {s.location ? (
                        external ? (
                          <a href={s.location} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal hover:underline">{s.topic}</a>
                        ) : (
                          <Link href={s.location} className="font-semibold text-teal hover:underline">{s.topic}</Link>
                        )
                      ) : (
                        <span className="font-semibold">{s.topic}</span>
                      )}
                      {s.description && <span className="block text-xs text-muted">{s.description}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge>{SYSTEM[s.system] ?? s.system}</Badge>
                      {ctx.role === 'director' && !s.owner_id && <Badge tone="warn">No owner</Badge>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
