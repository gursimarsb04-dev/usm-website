// Work tracking helpers shared by My week, Projects, Playbooks and the chapter plans page.
// Pure date and grouping functions (no imports) so they can be unit tested.

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority?: string | null;
  owner_id: string | null;
  owner_role?: string | null;
  due_date: string | null;
  project_id: string | null;
  ssa_id: string | null;
  sort?: number | null;
};

export type ProjectRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority?: string | null;
  owner_id: string | null;
  due_date: string | null;
  ssa_id: string | null;
  playbook_id: string | null;
  anchor_date: string | null;
};

export const OPEN = (t: Pick<TaskRow, 'status'>) => t.status !== 'done' && t.status !== 'cancelled';

export const PRIORITIES = [
  { key: 'urgent', label: 'Urgent' },
  { key: 'high', label: 'High' },
  { key: 'normal', label: 'Normal' },
  { key: 'low', label: 'Low' },
] as const;

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Today's date in New York as YYYY-MM-DD. */
export function todayET(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Today's date in Los Angeles: the marketing jobs (usm-marketing) plan the Content Calendar on Pacific days. */
export function todayPT(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Sunday that ends the week containing `ymd` (weeks run Monday to Sunday). */
export function endOfWeek(ymd: string): string {
  const dow = new Date(ymd + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  return addDays(ymd, dow === 0 ? 0 : 7 - dow);
}

export type WeekBuckets<T> = { overdue: T[]; thisWeek: T[]; next: T[]; later: T[]; undated: T[] };

/** Split open tasks into overdue / this week / next 14 days / later / no date. */
export function bucketTasks<T extends Pick<TaskRow, 'status' | 'due_date' | 'priority'>>(tasks: T[], today: string): WeekBuckets<T> {
  const eow = endOfWeek(today);
  const horizon = addDays(eow, 14);
  const out: WeekBuckets<T> = { overdue: [], thisWeek: [], next: [], later: [], undated: [] };
  for (const t of tasks.filter(OPEN)) {
    if (!t.due_date) out.undated.push(t);
    else if (t.due_date < today) out.overdue.push(t);
    else if (t.due_date <= eow) out.thisWeek.push(t);
    else if (t.due_date <= horizon) out.next.push(t);
    else out.later.push(t);
  }
  const byDue = (a: T, b: T) =>
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
    (PRIORITY_RANK[a.priority ?? 'normal'] ?? 2) - (PRIORITY_RANK[b.priority ?? 'normal'] ?? 2);
  for (const k of Object.keys(out) as (keyof WeekBuckets<T>)[]) out[k].sort(byDue);
  return out;
}

/** Month grid for a calendar: weeks (Monday first) of YYYY-MM-DD, with days outside the month included. */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  const dow = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Monday
  let day = addDays(first, -dow);
  const weeks: string[][] = [];
  do {
    const w: string[] = [];
    for (let i = 0; i < 7; i++) {
      w.push(day);
      day = addDays(day, 1);
    }
    weeks.push(w);
  } while (day.slice(0, 7) === month);
  return weeks;
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function isMonth(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

export function isYmd(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(v + 'T00:00:00Z');
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}
