// Loads projects, tasks and names for the work pages with the signed-in client (RLS scopes rows).
import { portalDb, safeQuery } from './portal';
import type { ProjectRow, TaskRow } from './work';

const TASK_COLS = 'id, title, status, priority, owner_id, owner_role, due_date, project_id, ssa_id, sort';
const PROJECT_COLS = 'id, title, description, status, priority, owner_id, due_date, ssa_id, playbook_id, anchor_date';

export async function loadWork(opts: { ownerId?: string; ssaId?: string; projectId?: string } = {}) {
  let tq = portalDb().from('tasks').select(TASK_COLS).neq('is_example', true)
    .order('due_date', { ascending: true, nullsFirst: false }).order('sort').limit(1000);
  let pq = portalDb().from('projects').select(PROJECT_COLS).neq('is_example', true)
    .order('due_date', { ascending: true, nullsFirst: false }).limit(500);
  if (opts.ownerId) tq = tq.eq('owner_id', opts.ownerId);
  if (opts.ssaId) {
    tq = tq.eq('ssa_id', opts.ssaId);
    pq = pq.eq('ssa_id', opts.ssaId);
  }
  if (opts.projectId) {
    tq = tq.eq('project_id', opts.projectId);
    pq = pq.eq('id', opts.projectId);
  }
  const [tasks, projects] = await Promise.all([safeQuery<TaskRow>(tq), safeQuery<ProjectRow>(pq)]);
  return { tasks: tasks.data, projects: projects.data, error: tasks.error ?? projects.error };
}

/** id -> display name for profiles (staff only see names; RLS on profiles applies). */
export async function loadNames(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const uniq = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!uniq.length) return {};
  const { data } = await safeQuery<{ id: string; full_name: string | null }>(
    portalDb().from('profiles').select('id, full_name').in('id', uniq),
  );
  return Object.fromEntries(data.map((p) => [p.id, p.full_name || 'Unnamed']));
}

export const titleMap = (projects: ProjectRow[]) => Object.fromEntries(projects.map((p) => [p.id, p.title]));
