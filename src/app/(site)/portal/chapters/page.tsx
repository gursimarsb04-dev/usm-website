
import PageHeader from '@/components/dashboard/PageHeader';
import EmptyState from '@/components/EmptyState';
import ChaptersClient from '@/components/portal/ChaptersClient';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { redirect } from 'next/navigation';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import type { DashboardSpec } from '@/lib/dashboard-spec';
import { AskPageContext } from '@/components/portal/AskUsm';
import { metricsContext } from '@/lib/metrics-context';
import { opsDimLabels } from '@/lib/dashboard-labels';
import { loadMetrics } from '@/lib/metrics-data';

const HEALTH: DashboardSpec = {
  version: 1,
  title: 'Chapter health',
  widgets: [
    { type: 'stat', metric: 'chapter_health', period: 'last-90d', title: 'Network average', span: 1 },
    { type: 'bar', metric: 'chapter_health', by: 'ssa_id', limit: 60, title: 'Chapter health, highest first', span: 3 },
  ],
};

export default async function ChaptersPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const [{ data, error }, health, labels] = await Promise.all([
    safeQuery(
      portalDb().from('ssas').select('id, name, school, slug, network_status, is_current, leaders_confirmed, status, year').order('name')
    ),
    loadMetrics(portalDb(), ['chapter_health']),
    opsDimLabels(),
  ]);
  return (
    <>
      <AskPageContext label="chapter health" text={`Chapter health:\n${metricsContext(HEALTH, health, labels)}`} />
      <PageHeader
        eyebrow="Chapters"
        title="SSA network"
        description="Confirm which chapters are current, active, and ready to show leaders publicly."
      />
      <DashboardRenderer spec={HEALTH} bundle={health} dimLabels={labels} />
      <p className="mt-2 text-xs text-teal-soft">How the score works: docs/SSA_HEALTH.md. A prompt to check in, not a grade.</p>
      {error && <p className="mt-4 text-sm text-amber-800">{error}</p>}
      {!data.length ? (
        <EmptyState title="No chapters" body="Run seed.sql after migrations." className="mt-6" />
      ) : (
        <div className="mt-6">
          <ChaptersClient chapters={data} />
        </div>
      )}
      <p className="mt-4 text-sm text-teal-soft">
        Public directory lists chapters marked current. The site headline stays “40+ SSAs” until you change site settings.
      </p>
    </>
  );
}
