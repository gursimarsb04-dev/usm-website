// Board, list and calendar views over the same tasks. Server components.
import Link from 'next/link';
import KanbanBoard from '@/components/dashboard/KanbanBoard';
import Badge from '@/components/dashboard/Badge';
import TaskList from './TaskList';
import { TASK_STATUSES } from '@/lib/ops-constants';
import { fmtDate } from '@/lib/dashboard';
import { monthGrid, shiftMonth, type TaskRow } from '@/lib/work';

export function WorkBoard({ tasks, projects, people }: { tasks: TaskRow[]; projects: Record<string, string>; people: Record<string, string> }) {
  const columns = TASK_STATUSES.filter((s) => s.key !== 'cancelled').map((s) => ({
    key: s.key,
    label: s.label,
    cards: tasks
      .filter((t) => t.status === s.key)
      .map((t) => ({
        id: t.id,
        title: t.title,
        href: t.project_id ? `/portal/projects/${t.project_id}` : undefined,
        meta: [
          t.due_date ? `Due ${fmtDate(t.due_date)}` : null,
          t.project_id ? projects[t.project_id] : null,
          t.owner_id ? people[t.owner_id] : null,
        ],
        badge: t.priority === 'urgent' || t.priority === 'high'
          ? <Badge tone={t.priority === 'urgent' ? 'bad' : 'warn'}>{t.priority}</Badge>
          : undefined,
      })),
  }));
  return <KanbanBoard columns={columns} />;
}

export function WorkCalendar({ tasks, month, today, hrefFor }: { tasks: TaskRow[]; month: string; today: string; hrefFor: (m: string) => string }) {
  const byDay = new Map<string, TaskRow[]>();
  for (const t of tasks) if (t.due_date) byDay.set(t.due_date, [...(byDay.get(t.due_date) ?? []), t]);
  const label = new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <section className="rounded-panel border border-teal/10 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <Link href={hrefFor(shiftMonth(month, -1))} className="text-xs font-semibold text-teal underline">Previous</Link>
        <h2 className="font-display text-lg font-semibold text-teal">{label}</h2>
        <Link href={hrefFor(shiftMonth(month, 1))} className="text-xs font-semibold text-teal underline">Next</Link>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl bg-teal/10 text-xs">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="bg-mist/60 px-2 py-1 font-semibold text-teal-soft">{d}</div>
        ))}
        {monthGrid(month).flat().map((day) => {
          const items = byDay.get(day) ?? [];
          const inMonth = day.startsWith(month);
          return (
            <div key={day} className={`min-h-[84px] bg-white p-1.5 ${inMonth ? '' : 'opacity-40'}`}>
              <p className={`text-[11px] ${day === today ? 'font-bold text-brand' : 'text-teal-soft'}`}>{Number(day.slice(8))}</p>
              <ul className="mt-1 space-y-1">
                {items.slice(0, 3).map((t) => (
                  <li key={t.id} title={t.title} className={`truncate rounded px-1 py-0.5 ${t.status === 'done' ? 'bg-emerald-50 text-emerald-800 line-through' : 'bg-mist text-teal-ink'}`}>
                    {t.title}
                  </li>
                ))}
                {items.length > 3 && <li className="text-[10px] text-teal-soft">+{items.length - 3} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
      {tasks.some((t) => !t.due_date) && (
        <p className="mt-2 text-xs text-teal-soft">{tasks.filter((t) => !t.due_date).length} task(s) have no due date; see the list view.</p>
      )}
    </section>
  );
}

export function WorkList({ tasks, projects, people, today }: { tasks: TaskRow[]; projects: Record<string, string>; people: Record<string, string>; today: string }) {
  return (
    <section className="rounded-panel border border-teal/10 bg-white p-5">
      <TaskList tasks={tasks} projects={projects} people={people} today={today} empty="No tasks match." />
    </section>
  );
}

export function ViewTabs({ view, hrefFor }: { view: string; hrefFor: (v: string) => string }) {
  return (
    <nav aria-label="View" className="flex gap-1 rounded-btn bg-mist/60 p-1 text-xs font-semibold">
      {[['board', 'Board'], ['list', 'List'], ['calendar', 'Calendar']].map(([k, l]) => (
        <Link key={k} href={hrefFor(k)} aria-current={view === k ? 'page' : undefined}
          className={`rounded-btn px-3 py-1.5 ${view === k ? 'bg-white text-teal shadow-sm' : 'text-teal-soft hover:text-teal'}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
