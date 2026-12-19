
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import Badge from '@/components/dashboard/Badge';
import EmptyState from '@/components/EmptyState';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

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
      <PageHeader eyebrow="Settings" title="Settings" description="People, site copy, and integrations." />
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
          Mailchimp sync and Google Ads stay out of the main nav until connected. Slack digest is Phase 2.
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
