// Shared server-side helpers for the /dashboard (Director / Sevadaar) area.
//
// The dashboard is written against tables from migration 011, which may not be
// merged yet. Everything here is defensive: a missing env var, a missing
// table, or an RLS denial turns into an empty result plus a recorded `error`,
// never a thrown exception, so pages can always render an EmptyState.
//
// Expected 011 tables / columns (adjust here if the migration differs):
//   profiles.role           'director' | 'sevadaar' (legacy 'usm_admin' = director)
//   grants                  id, title, funder, stage, amount, deadline, platform_url,
//                           owner_id, doc_url, notes, decision_date, report_due,
//                           checklist (jsonb {key: boolean}), created_at
//   tasks                   id, title, status, owner_id, due_date, grant_id, event_id, notes
//   ai_helpers              id, name, description, active, last_run_at
//   content_changes         id, source, target_table, target_id, field, summary,
//                           proposed_value, proposed_by, approved (bool|null),
//                           reviewed_by, reviewed_at, created_at
//   donors / gifts          donors(id, name, email, ...), gifts(id, donor_id, amount, given_at)
// Existing tables reused: ssas, events, support_requests (help requests),
// wrapped_submissions, newsletter_subscribers.
import { cache } from 'react';
import { supabaseServer } from './supabase-server';

export type DashboardRole = 'director' | 'sevadaar';

export type DashboardContext =
  | { status: 'ok'; role: DashboardRole; userId: string; name: string | null; email: string | null }
  | { status: 'no-env' }
  | { status: 'no-auth' }
  | { status: 'no-access'; reason: string };

export const supabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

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

/**
 * Run a Supabase query and flatten the outcome. Accepts a thenable builder so
 * callers can write `safe(sb.from('grants').select('*'))`.
 */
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

/** Supabase client for dashboard reads (user session, so RLS applies). */
export function dashboardDb() {
  return supabaseServer();
}

// ── Domain types ────────────────────────────────────────────────────────────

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
  { key: 'doing', label: 'Doing' },
  { key: 'done', label: 'Done' },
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
  doc_url: string | null;
  notes: string | null;
  decision_date: string | null;
  report_due: string | null;
  checklist: Record<string, boolean> | null;
};

export type Task = {
  id: string;
  title: string | null;
  status: string | null;
  owner_id: string | null;
  due_date: string | null;
  grant_id: string | null;
  event_id: string | null;
  notes: string | null;
};

export type ContentChange = {
  id: string;
  source: string | null;
  target_table: string | null;
  target_id: string | null;
  field: string | null;
  summary: string | null;
  proposed_value: string | null;
  proposed_by: string | null;
  approved: boolean | null;
  created_at: string | null;
};

export function grantTitle(g: Pick<Grant, 'title' | 'funder'>) {
  return g.title || g.funder || 'Untitled grant';
}

// ── Formatting helpers ──────────────────────────────────────────────────────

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

/** ISO date (yyyy-mm-dd) offset from today, in UTC. */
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

/** Map of profile id -> display name, for owner columns. */
export async function loadOwnerNames(ids: (string | null | undefined)[]) {
  const unique = Array.from(new Set(ids.filter(Boolean))) as string[];
  const names = new Map<string, string>();
  if (!unique.length) return names;
  const { data } = await safe<{ id: string; full_name: string | null }>(
    dashboardDb().from('profiles').select('id, full_name').in('id', unique)
  );
  data.forEach(p => names.set(p.id, p.full_name || 'Unnamed'));
  return names;
}

/** Tasks live in `tasks`; fall back to `projects` if that's what 011 shipped. */
export async function loadTasks(ctx: Extract<DashboardContext, { status: 'ok' }>) {
  const build = (table: string) => {
    let q = dashboardDb().from(table).select('*').order('due_date', { ascending: true, nullsFirst: false });
    if (ctx.role === 'sevadaar') q = q.eq('owner_id', ctx.userId);
    return q;
  };
  let res = await safe<Task>(build('tasks'));
  if (res.error) {
    const alt = await safe<Task>(build('projects'));
    if (!alt.error) res = alt;
  }
  return res;
}

export type OkContext = Extract<DashboardContext, { status: 'ok' }>;

/**
 * Pages call this after the layout has already gated on auth. Returns null
 * (so the page renders nothing) if the context isn't usable, which only
 * happens if a page is rendered outside the dashboard layout.
 */
export async function okContext(): Promise<OkContext | null> {
  const ctx = await getDashboardContext();
  return ctx.status === 'ok' ? ctx : null;
}
