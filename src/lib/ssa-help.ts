// Client-safe constants shared by /ssa/help and /api/ssa/help-requests.
// Values must match the help_requests check constraints in 011_roles_content_dashboard.sql.
export const HELP_CATEGORIES = [
  { value: 'speaker', label: 'Find a speaker' },
  { value: 'funding', label: 'Funding' },
  { value: 'board_support', label: 'Board / leadership support' },
  { value: 'event_help', label: 'Event planning help' },
  { value: 'resource', label: 'Resources or materials' },
  { value: 'marketing', label: 'Marketing / promotion' },
  { value: 'website', label: 'Website' },
  { value: 'other', label: 'Something else' },
] as const;

export const HELP_URGENCIES = [
  { value: 'low', label: 'Low: whenever you can' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High: within a few days' },
  { value: 'urgent', label: 'Urgent: event is imminent' },
] as const;

export const HELP_STATUS_LABEL: Record<string, string> = {
  new: 'Received',
  in_review: 'In review',
  in_progress: 'In progress',
  resolved: 'Resolved',
  declined: 'Declined',
};
