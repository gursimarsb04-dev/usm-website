import Link from 'next/link';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

// Working pages that are not in the director's menu, because they have no data yet or are only
// needed now and then.
const MORE_TOOLS: { href: string; title: string; body: string }[] = [
  { href: '/portal/signups', title: 'Sign-ups', body: 'Network and program forms from the website' },
  { href: '/portal/admin', title: 'Admin', body: 'Chapters, applications, subscribers, alerts and the agent' },
  { href: '/portal/inbox', title: 'Inbox', body: 'Help requests, deadlines and overdue tasks' },
  { href: '/portal/help', title: 'Help requests', body: 'What chapters asked for' },
  { href: '/portal/me', title: 'My week', body: 'Your tasks and deadlines' },
  { href: '/portal/projects', title: 'Projects', body: 'Tasks on a board, list or calendar' },
  { href: '/portal/playbooks', title: 'Playbooks', body: 'Repeatable checklists' },
  { href: '/portal/people', title: 'People', body: 'Contacts and history' },
  { href: '/portal/orgs', title: 'Organizations', body: 'Funders, schools and partners' },
  { href: '/portal/pipelines', title: 'Pipelines', body: 'Relationships and grants by stage' },
  { href: '/portal/setup', title: 'Data sources', body: 'Sheets and Notion databases the portal reads' },
  { href: '/portal/resources', title: 'Resources', body: 'SOPs and documents' },
  { href: '/portal/start', title: 'Start here', body: 'First-week guide and where things live' },
];

export default async function SettingsPage() {
  const ctx = await okPortal(['director', 'sevadaar']);
  if (!ctx) return null;

  const { data: integrations } = await safeQuery(
    portalDb().from('integration_status').select('*').order('name')
  );
  const { data: settings } = await safeQuery(
    portalDb().from('site_settings').select('*')
  );

  return (
    <>
      <PageHeader title="Settings" description="People, integrations and the tools that are not in the menu." />
      {ctx.role === 'director' && (
        <Panel className="mt-6" title="More tools">
          <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {MORE_TOOLS.map((t) => (
              <li key={t.href}>
                <Link href={t.href} className="block border-b border-rule py-3 hover:text-brand">
                  <span className="font-semibold text-teal">{t.title}</span>
                  <span className="block text-sm text-muted">{t.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {ctx.role === 'director' && (
        <Panel className="mt-6" title="People & roles">
          <EmptyState
            title="Invite from Supabase Auth for now"
            body="Invite a user by email in the Supabase dashboard, then set profiles.role and profiles.ssa_id as a director (SQL or table editor). Self-serve role/chapter changes are blocked."
          />
        </Panel>
      )}
      <Panel className="mt-6" title="Site settings">
        {!settings.length ? (
          <p className="text-sm text-teal-soft">Run migrations 013 and 015 to seed chapter_count_label (40+ SSAs).</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {settings.map((s: any) => (
              <li key={s.key}>
                <span className="font-semibold">{s.key}</span>: {JSON.stringify(s.value)}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="mt-6" title="Integrations">
        <p className="mb-4 text-sm text-teal-soft">
          What the portal is connected to. Google Ads numbers are entered by hand for now; see the marketing dashboard.
        </p>
        <ul className="divide-y divide-teal/10">
          {(integrations.length ? integrations : [
            { name: 'mailchimp', status: 'coming_soon' },
            { name: 'google_ads', status: 'coming_soon' },
            { name: 'slack_digest', status: 'coming_soon' },
            { name: 'brevo_smtp', status: 'not_connected' },
          ]).map((i: any) => (
            <li key={i.name} className="flex items-center justify-between py-3">
              <span className="font-semibold capitalize">{String(i.name).replace(/_/g, ' ')}</span>
              <Badge>{i.status}</Badge>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
