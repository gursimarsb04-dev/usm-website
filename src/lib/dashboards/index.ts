// Built-in dashboards. Code templates, validated at build time by the spec test.
// Custom and agent-built dashboards are rows in public.dashboards with the same shape.
import type { DashboardSpec, Widget } from '../dashboard-spec';

export const OPS_DASHBOARD: DashboardSpec = {
  version: 1,
  title: 'Operations',
  description: 'Director view. Every number comes from metric_snapshots; nothing is counted on the page.',
  widgets: [
    { type: 'stat', metric: 'grants_by_stage', title: 'Grants in pipeline', href: '/portal/grants' },
    { type: 'stat', metric: 'grant_deadlines_30d', title: 'Grant deadlines, next 30 days', href: '/portal/grants' },
    { type: 'stat', metric: 'approvals_waiting', title: 'Approvals waiting', href: '/portal/review' },
    { type: 'stat', metric: 'open_form_submissions', title: 'Open form submissions', href: '/portal/signups' },
    { type: 'bar', metric: 'grants_by_stage', by: 'stage', title: 'Grants by stage', href: '/portal/grants' },
    { type: 'trend', metric: 'donations_by_month', grain: 'month', limit: 12, title: 'Donations by month' },
    { type: 'stat', metric: 'grant_dollars_awarded', title: 'Grant dollars awarded' },
    { type: 'stat', metric: 'mailchimp_list_size', title: 'Mailing list size' },
    { type: 'stat', metric: 'chapter_health', period: 'last-90d', title: 'Average chapter health', href: '/portal/chapters' },
    { type: 'stat', metric: 'active_chapters', grain: 'school_year', title: 'Active chapters' },
    { type: 'table', metric: 'chapter_health', by: 'ssa_id', limit: 8, title: 'Chapters needing a check-in', hint: 'Lowest scores first', href: '/portal/chapters' },
    { type: 'list', metric: 'open_form_submissions', by: 'form', title: 'Open forms by type', href: '/portal/signups' },
    { type: 'list', metric: 'approvals_waiting', by: 'kind', title: 'Approvals by kind', href: '/portal/review' },
    { type: 'trend', metric: 'students_reached', grain: 'school_year', title: 'Students reached by school year' },
    { type: 'gap_list', metric: 'gap_grants_no_owner', by: 'grant_id', row_href: '/portal/grants/{key}', action: 'assign_grant_to_me', title: 'Grants with no owner', limit: 10 },
    { type: 'gap_list', metric: 'gap_chapters_no_contact', by: 'ssa_id', period: 'last-90d', title: 'Chapters with no contact in 90 days', hint: 'No event, help request or logged activity', href: '/portal/chapters', limit: 10 },
    { type: 'gap_list', metric: 'gap_events_no_attendance', by: 'event_id', period: 'last-180d', title: 'Past events missing attendance', limit: 10 },
  ],
};

/** One chapter's view. Leaders only ever receive their own chapter's rows (RLS). */
export function chapterDashboard(ssaId: string): DashboardSpec {
  return {
    version: 1,
    title: 'Your chapter',
    description: 'Chapter health from events, members and help-request follow-up.',
    widgets: [
      {
        type: 'stat',
        metric: 'chapter_health',
        period: 'last-90d',
        where: { ssa_id: ssaId },
        title: 'Chapter health (0-100)',
        hint: 'A prompt to check in, not a grade',
        span: 2,
      },
    ],
  };
}

/** Google asks Ad Grants accounts to keep at least this click-through rate every month, in percent. */
export const AD_GRANTS_CTR_FLOOR = 5;

/**
 * /portal/dashboards/marketing, one section per question. Posts shipped and top posts are drawn by
 * the page itself: they are read live from Notion, not from metric_snapshots.
 */
export const MARKETING_SECTIONS: { key: 'signups' | 'registrations' | 'ads'; title: string; widgets: Widget[] }[] = [
  {
    key: 'signups',
    title: 'Where do email signups come from?',
    widgets: [
      { type: 'stat', metric: 'email_signups', period: 'last-30d', title: 'New signups' },
      { type: 'stat', metric: 'email_signups', period: 'all', title: 'All signups' },
      { type: 'bar', metric: 'email_signups', by: 'source', period: 'last-30d', title: 'By form, last 30 days' },
      { type: 'trend', metric: 'email_signups', grain: 'month', limit: 12, title: 'By month', hint: 'The latest month is not over yet' },
      { type: 'bar', metric: 'email_signups', by: 'source', period: 'all', title: 'By form, all time' },
    ],
  },
  {
    key: 'registrations',
    title: 'Are people registering for events?',
    widgets: [
      { type: 'stat', metric: 'event_registrations', period: 'last-30d', title: 'Confirmed', hint: 'Paid or free' },
      { type: 'stat', metric: 'event_registrations', period: 'all', title: 'Confirmed, all events' },
      { type: 'list', metric: 'event_registrations', by: 'payment_status', period: 'all', title: 'Every registration by status' },
      { type: 'bar', metric: 'event_registrations', by: 'event_slug', period: 'all', title: 'Confirmed by event', span: 4 },
    ],
  },
  {
    key: 'ads',
    title: 'Is the Google Ad Grants account safe?',
    widgets: [
      { type: 'stat', metric: 'ad_grants_ctr', grain: 'month', title: 'Click-through rate, latest month', target: AD_GRANTS_CTR_FLOOR, target_label: 'floor' },
      { type: 'trend', metric: 'ad_grants_ctr', grain: 'month', limit: 12, title: 'Click-through rate by month', target: AD_GRANTS_CTR_FLOOR, target_label: 'monthly floor from Google', span: 3 },
      { type: 'stat', metric: 'ad_grants_conversions_30d', period: 'last-30d', title: 'Conversions', span: 2 },
      { type: 'stat', metric: 'ad_grants_spend_30d', period: 'last-30d', title: 'Spend', span: 2 },
    ],
  },
];

export const MARKETING_DASHBOARD: DashboardSpec = {
  version: 1,
  title: 'Marketing',
  description: 'What we shipped, what worked, who signed up, and whether the ads account is healthy.',
  widgets: MARKETING_SECTIONS.flatMap((s) => s.widgets),
};

/** Public numbers only (public_safe metrics, read through the public_metrics view). */
export const IMPACT_METRICS = [
  { metric: 'active_chapters', grain: 'school_year' as const, label: 'SSAs in the network' },
  { metric: 'events_this_term', grain: 'term' as const, label: 'Events this term' },
  { metric: 'students_reached', grain: 'school_year' as const, label: 'Students reached this school year' },
];

export const BUILTIN_DASHBOARDS = { ops: OPS_DASHBOARD, marketing: MARKETING_DASHBOARD, chapter: chapterDashboard('00000000-0000-4000-8000-000000000000') } as const;
