import EmptyState from '@/components/EmptyState';
import DataNotice from '@/components/dashboard/DataNotice';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import StatCard from '@/components/dashboard/StatCard';
import { dashboardDb, okContext } from '@/lib/dashboard';
import { getMailchimpSyncStatus } from '@/lib/mailchimp-sync';

async function count(segment?: string) {
  try {
    let q = dashboardDb().from('newsletter_subscribers').select('*', { count: 'exact', head: true });
    if (segment) q = q.eq('segment', segment);
    const { count, error } = await q;
    return { n: error ? null : count ?? 0, error: error?.message ?? null };
  } catch (e) {
    return { n: null, error: e instanceof Error ? e.message : 'Query failed' };
  }
}

export default async function EmailPage() {
  const ctx = await okContext();
  if (!ctx) return null;

  const [total, students, alumni, sync] = await Promise.all([
    count(),
    count('student'),
    count('alumni_donor'),
    getMailchimpSyncStatus(),
  ]);
  const show = (n: number | null) => (n === null ? '—' : n);

  return (
    <>
      <PageHeader
        eyebrow="Email"
        title="Subscribers"
        description="Newsletter subscribers captured on the website, split by segment."
      />
      <DataNotice errors={[total.error]} what="subscriber" />
      {total.n === 0 && !total.error && (
        <EmptyState className="mb-6" title="No subscribers yet" body="Signups from the footer, blog and contact page will be counted here." />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total subscribers" value={show(total.n)} />
        <StatCard label="Students" value={show(students.n)} hint="segment: student" />
        <StatCard label="Alumni & donors" value={show(alumni.n)} hint="segment: alumni_donor" />
      </div>

      <Panel title="Mailchimp sync" className="mt-6">
        <p className="text-sm leading-relaxed">
          {sync.note} Individual signups are pushed to Mailchimp as they happen; the full audience sync and
          campaign reporting live in the sibling <code className="rounded bg-mist px-1">usm-website-backend</code> repo.
        </p>
        <p className="mt-2 text-xs text-teal-ink/60">
          Last full sync: {sync.lastSyncedAt ?? 'never (stub — see src/lib/mailchimp-sync.ts)'}
        </p>
      </Panel>
    </>
  );
}
