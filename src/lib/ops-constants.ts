/** Client-safe ops constants (no server imports). */

export const GRANT_STAGES = [
  { key: 'research', label: 'Research' },
  { key: 'selected', label: 'Selected' },
  { key: 'waiting_approval', label: 'Waiting for approval' },
  { key: 'draft_zero', label: 'Draft Zero' },
  { key: 'consulting_review', label: 'Consulting review' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'awarded', label: 'Awarded' },
  { key: 'declined', label: 'Declined' },
  { key: 'reporting_due', label: 'Reporting due' },
] as const;

export const DRAFT_ZERO_CHECKLIST = [
  { key: 'create_platform_account', label: 'Create platform account' },
  { key: 'read_open_application', label: 'Read open application' },
  { key: 'collect_all_questions', label: 'Collect all questions' },
  { key: 'answer_in_google_doc', label: 'Answer in Google Doc' },
  { key: 'flag_unsure', label: 'Flag anything unsure' },
] as const;

export const TASK_STATUSES = [
  { key: 'todo', label: 'To do' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'done', label: 'Done' },
  { key: 'cancelled', label: 'Cancelled' },
] as const;
