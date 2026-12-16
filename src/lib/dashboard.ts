// Shared server-side helpers for the /dashboard (Director / Sevadaar) area.
//
// Defensive against missing env / tables / RLS: never throw; pages render EmptyState.
// Column names match migration 011_roles_content_dashboard.sql.
import { cache } from 'react';
import { supabaseServer } from './supabase-server';
import { isSupabaseConfigured } from './supabase-config';

export type DashboardRole = 'director' | 'sevadaar';

export type DashboardContext =
  | { status: 'ok'; role: DashboardRole; userId: string; name: string | null; email: string | null }
  | { status: 'no-env' }
  | { status: 'no-auth' }
  | { status: 'no-access'; reason: string };

export const supabaseConfigured = () => isSupabaseConfigured();

const DIRECTOR_ROLES = ['director', 'usm_admin'];
const SEVADAAR_ROLES = ['sevadaar'];

/** Resolve who is looking at the dashboard. Never throws. */
export const getDashboardContext = cache(async (): Promise<DashboardContext> => {
  if (!supabaseConfigured()) return { status: 'no-env' };
  try {
    const sb = supabaseServer();
    const { data: auth, error: authErr } = await sb.auth.getUser();
    if (authErr || !auth?.user) return { status: 'no-auth' };

    const { data: profile, error: profErr } = await sb
      .from('profiles')
      .select('full_name, role')
      .eq('id', auth.user.id)
      .maybeSingle();
    if (profErr) return { status: 'no-access', reason: 'Could not read your profile.' };

    const role = profile?.role as string | undefined;
    const base = {
      userId: auth.user.id,
      name: (profile?.full_name as string | null) ?? null,
      email: auth.user.email ?? null,
    };
    if (role && DIRECTOR_ROLES.includes(role)) return { status: 'ok', role: 'director', ...base };
    if (role && SEVADAAR_ROLES.includes(role)) return { status: 'ok', role: 'sevadaar', ...base };
    return { status: 'no-access', reason: 'Your account is not set up as a Director or Sevadaar.' };
  } catch {
    return { status: 'no-env' };
  }
});

export type QueryResult<T> = { data: T[]; error: string | null };

export async function safe<T = Record<string, any>>(
  query: PromiseLike<{ data: any; error: { message: string } | null }>
): Promise<QueryResult<T>> {
  try {
    const { data, error } = await query;
    if (error) return { data: [], error: error.message };
    return { data: (data ?? []) as T[], error: null };
  } catch (e) {
    return { data: [], error: e instanceof Error ? e.message : 'Query failed' };
  }
}

export function dashboardDb() {
  return supabaseServer();
}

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

export type Grant = {
  id: string;
  title: string | null;
  funder: string | null;
  stage: string | null;
  amount: number | null;
  deadline: string | null;
  platform_url: string | null;
  owner_id: string | null;
  doc_link: string | null;
  notes: string | null;
  decision_date: string | null;
  report_due: string | null;
  draft_zero_checklist: { item: string; done?: boolean }[] | null;
};

export type Task = {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  owner_id: string | null;
  due_date: string | null;
  project_id: string | null;
  linked_grant_id: string | null;
  linked_event_id: string | null;
};

export type ContentChange = {
  id: string;
  source: string | null;
  table_name: string | null;
  row_id: string | null;
  field_name: string | null;
  before_json: unknown;
  after_json: unknown;
  notes: string | null;
  changed_by: string | null;
  approved: boolean | null;
  created_at: string | null;
};

export function grantTitle(g: Pick<Grant, 'title' | 'funder'>) {
  return g.title || g.funder || 'Untitled grant';
}

export function fmtDate(d?: string | null) {
  if (!d) return '—';
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtMoney(n?: number | string | null) {
  if (n === null || n === undefined || n === '') return '—';
  const v = Number(n);
  if (Number.isNaN(v)) return '—';
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

export function isoDay(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function daysUntil(d?: string | null) {
  if (!d) return null;
  const target = new Date(d.length === 10 ? `${d}T00:00:00Z` : d).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / 86_400_000);
}

export async function loadOwnerNames(ids: (string | null | undefined)[]) {
  const unique = Array.from(new Set(ids.filter(Boolean))) as string[];
  const names = new Map<string, string>();
  if (!unique.length) return names;
  const { data } = await safe<{ id: string; full_name: string | null }>(
    dashboardDb().from('profiles').select('id, full_name').in('id', unique)
  );
  data.forEach((p) => names.set(p.id, p.full_name || 'Unnamed'));
  return names;
}

export async function loadTasks(ctx: Extract<DashboardContext, { status: 'ok' }>) {
  let q = dashboardDb()
    .from('tasks')
    .select('*')
    .order('due_date', { ascending: true, nullsFirst: false });
  if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
  return safe<Task>(q);
}

export type OkContext = Extract<DashboardContext, { status: 'ok' }>;

export async function okContext(): Promise<OkContext | null> {
  const ctx = await getDashboardContext();
  return ctx.status === 'ok' ? ctx : null;
}
