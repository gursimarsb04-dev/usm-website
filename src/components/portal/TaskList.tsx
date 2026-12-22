import Link from 'next/link';
import Badge from '@/components/dashboard/Badge';
import TaskStatusSelect from './TaskStatusSelect';
import { fmtDate } from '@/lib/dashboard';
import type { TaskRow } from '@/lib/work';

export default function TaskList({
  tasks,
  projects = {},
  people = {},
  today,
  empty = 'Nothing here.',
  editable = true,
}: {
  tasks: TaskRow[];
  projects?: Record<string, string>;
  people?: Record<string, string>;
  today?: string;
  empty?: string;
  editable?: boolean;
}) {
  if (!tasks.length) return <p className="text-sm text-teal-soft">{empty}</p>;
  return (
    <ul className="divide-y divide-teal/10">
      {tasks.map((t) => {
        const late = today && t.due_date && t.due_date < today && t.status !== 'done' && t.status !== 'cancelled';
        return (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="min-w-0">
              <p className="font-semibold text-teal-ink">
                {t.title}{' '}
                {t.priority && ['urgent', 'high'].includes(t.priority) && (
                  <Badge tone={t.priority === 'urgent' ? 'bad' : 'warn'}>{t.priority}</Badge>
                )}
              </p>
              <p className={`text-xs ${late ? 'text-red-700' : 'text-teal-soft'}`}>
                {t.due_date ? `Due ${fmtDate(t.due_date)}` : 'No due date'}
                {t.project_id && projects[t.project_id] && (
                  <>
                    {' · '}
                    <Link href={`/portal/projects/${t.project_id}`} className="underline">{projects[t.project_id]}</Link>
                  </>
                )}
                {t.owner_id && people[t.owner_id] ? ` · ${people[t.owner_id]}` : ''}
              </p>
            </div>
            {editable ? <TaskStatusSelect id={t.id} status={t.status} title={t.title} /> : <Badge>{t.status}</Badge>}
          </li>
        );
      })}
    </ul>
  );
}
