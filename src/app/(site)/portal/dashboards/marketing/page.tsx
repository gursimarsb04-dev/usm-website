import Link from 'next/link';
import { redirect } from 'next/navigation';
import DashboardRenderer from '@/components/dashboard/DashboardRenderer';
import PageHeader from '@/components/dashboard/PageHeader';
import { AskPageContext } from '@/components/portal/AskUsm';
import { fmtDate } from '@/lib/dashboard';
import { series } from '@/lib/dashboard-spec';
import { AD_GRANTS_CTR_FLOOR, MARKETING_DASHBOARD, MARKETING_SECTIONS } from '@/lib/dashboards';
import { metricsContext } from '@/lib/metrics-context';
import { fmtAsOf, loadMetrics } from '@/lib/metrics-data';
import { okPortal, portalDb } from '@/lib/portal';
import { postDay, postedBetween, shippedVsPlanned, topPosts } from '@/lib/posts';
import { callPosts } from '@/lib/posts-server';
import { addDays, todayPT } from '@/lib/work';

export const dynamic = 'force-dynamic';

const LABELS = {
  source: { footer: 'Footer form', blog: 'Blog posts', contact: 'Contact page', unknown: 'Not recorded' },
  payment_status: { paid: 'Paid', free: 'Free', pending: 'Unfinished checkout', canceled: 'Canceled' },
};
const WINDOW_DAYS = 90;

export default async function MarketingDashboardPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const today = todayPT();
  const from = addDays(today, 1 - WINDOW_DAYS); // today counts as one of the days
  const [bundle, list] = await Promise.all([
    loadMetrics(portalDb(), Array.from(new Set(MARKETING_DASHBOARD.widgets.map((w) => w.metric)))),
    callPosts({ action: 'list', from }),
  ]);

  const shipped = list.ok ? shippedVsPlanned(list.data.posts, today) : [];
  const posted = list.ok ? postedBetween(list.data.posts, from, today) : [];
  const top = topPosts(posted);
  const missing = posted.filter((p) => p.reach === null).length;
  const ctr = series(bundle.rows.get('ad_grants_ctr') ?? [], { grain: 'month' }).filter((m) => m.value !== null);
  const below = ctr.filter((m) => (m.value as number) < AD_GRANTS_CTR_FLOOR).length;

  // e.g. "Dec 1 to Dec 18, 2026: 4 clicks / 113 impressions", so a part month never reads as a whole one.
  const latest = ctr[ctr.length - 1]?.period;
  const span = (bundle.rows.get('ad_grants_ctr') ?? []).find((r) => r.period === latest)?.source_ref?.rule;

  const intro: Record<string, React.ReactNode> = {
    signups: 'People who gave their email on the website. Mailchimp has its own total, which also counts imports.',
    registrations: 'Sign-ups through the website. An unfinished checkout never became a registration.',
    ads: ctr.length
      ? `${below} of ${ctr.length} month${ctr.length === 1 ? '' : 's'} on record ${below === 1 ? 'is' : 'are'} under ${AD_GRANTS_CTR_FLOOR}%. Google can pause an Ad Grants account that stays under ${AD_GRANTS_CTR_FLOOR}% for two months in a row.${typeof span === 'string' ? ` The latest month covers ${span}.` : ''}`
      : 'No ad numbers have been entered yet.',
  };
  const source = list.ok && <p className="mt-4 text-xs text-muted">Source: Notion, USM Content Calendar, as of {fmtAsOf(list.data.fetched_at)}. Days are Pacific time.{list.data.truncated && <span className="text-amber-800"> The calendar has more posts than this page reads, so these counts are incomplete.</span>}</p>;
  const failed = !list.ok && <p className="text-sm text-amber-800">{list.error}</p>;

  const context = [
    list.ok && list.data.truncated ? '- The post counts are incomplete: the calendar has more posts than the page reads.' : '',
    ...shipped.map((s) => `- Posts shipped, ${s.label.toLowerCase()} (${s.from} to ${s.to}): ${s.shipped} of ${s.planned} planned`),
    ...top.map((t) => `- Top post: "${t.post.title}" ${t.score.toFixed(1)} shares and saves per 1,000 reach`),
    metricsContext(MARKETING_DASHBOARD, bundle, LABELS),
  ].filter(Boolean).join('\n');

  return (
    <>
      <AskPageContext label="the marketing numbers" text={`Marketing dashboard on ${today}:\n${context}`} />
      <PageHeader title="Marketing" description={MARKETING_DASHBOARD.description}
        actions={<Link href="/portal/drafts" className="rounded-btn bg-teal px-4 py-2.5 font-display text-sm font-semibold text-white hover:bg-navy-hover">Open drafts</Link>} />

      <Section title="Are we shipping what we planned?" intro="Posts marked Posted, out of every post with a publish date in that week or month. Dropped posts do not count, and a post dated later than today has not shipped yet.">
        <div className="rounded-panel border border-rule bg-white p-5">
          {failed || (
            <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
              {shipped.map((s) => (
                <li key={s.label} title={`${s.label}: ${s.shipped} posted of ${s.planned} planned`}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span><span className="font-semibold text-ink">{s.label}</span> <span className="text-xs text-muted">{fmtDate(s.from)} to {fmtDate(s.to)}</span></span>
                    <span className="shrink-0 font-semibold tabular-nums text-ink">{s.planned ? `${s.shipped} of ${s.planned}` : 'None planned'}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-r bg-mist">
                    {s.shipped > 0 && <div className="h-2 rounded-r bg-brand" style={{ width: `${(s.shipped / s.planned) * 100}%` }} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {source}
        </div>
      </Section>

      <Section title="Which posts work best?" intro={`Shares plus saves for every 1,000 people reached. Posts from the last ${WINDOW_DAYS} days with a reach number.`}>
        <div className="rounded-panel border border-rule bg-white p-5">
          {failed || (top.length ? (
            <ol className="divide-y divide-rule text-sm">
              {top.map(({ post, score }) => (
                <li key={post.id} className="flex items-baseline justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <a href={post.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">{post.title}</a>
                    <span className="block text-xs text-muted">{[post.platform, post.format, fmtDate(postDay(post.date))].filter(Boolean).join(', ')}. Reach {post.reach?.toLocaleString('en-US')}, shares {post.shares ?? 0}, saves {post.saves ?? 0}</span>
                  </span>
                  <span className="shrink-0 font-display text-lg font-bold tabular-nums text-teal">{score.toFixed(1)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-muted">No results logged yet. Mark a post as posted in Drafts, then log its reach, shares and saves.</p>)}
          {missing > 0 && <p className="mt-3 text-sm text-ink">{missing} posted {missing === 1 ? 'post has' : 'posts have'} no reach yet. <Link href="/portal/drafts" className="font-semibold text-brand hover:underline">Log results</Link></p>}
          {source}
        </div>
      </Section>

      {MARKETING_SECTIONS.map((s) => (
        <Section key={s.key} title={s.title} intro={intro[s.key]}>
          <DashboardRenderer spec={{ version: 1, title: s.title, widgets: s.widgets }} bundle={bundle} dimLabels={LABELS} />
        </Section>
      ))}
    </>
  );
}

function Section({ title, intro, children }: { title: string; intro: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="border-t border-ink pt-3 font-display text-xl font-bold text-teal">{title}</h2>
      <p className="mb-4 mt-1 max-w-[70ch] text-sm text-muted">{intro}</p>
      {children}
    </section>
  );
}
