// Built-in dashboards. Code templates, validated at build time by the spec test.
// Custom and agent-built dashboards are rows in public.dashboards with the same shape.
import type { DashboardSpec } from '../dashboard-spec';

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

/** Public numbers only (public_safe metrics, read through the public_metrics view). */
export const IMPACT_METRICS = [
  { metric: 'active_chapters', grain: 'school_year' as const, label: 'SSAs in the network' },
  { metric: 'events_this_term', grain: 'term' as const, label: 'Events this term' },
  { metric: 'students_reached', grain: 'school_year' as const, label: 'Students reached this school year' },
];

export const BUILTIN_DASHBOARDS = { ops: OPS_DASHBOARD, chapter: chapterDashboard('00000000-0000-4000-8000-000000000000') } as const;
