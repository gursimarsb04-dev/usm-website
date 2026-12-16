
'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TASK_STATUSES } from '@/lib/ops-constants';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const label = 'block text-xs font-semibold uppercase tracking-wider text-teal-soft';

export default function ProjectsClient({
  projects,
  tasks,
  canCreateProject,
  userId,
}: {
  projects: any[];
  tasks: any[];
  canCreateProject: boolean;
  userId: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);

  async function createProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await fetch('/api/portal/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: fd.get('title'),
        description: fd.get('description'),
        due_date: fd.get('due_date'),
        status: 'active',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(data.error || 'Failed');
    (e.target as HTMLFormElement).reset();
    router.refresh();
  }

  async function createTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await fetch('/api/portal/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: fd.get('title'),
        due_date: fd.get('due_date'),
        project_id: fd.get('project_id') || null,
        owner_id: userId,
        status: 'todo',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(data.error || 'Failed');
    (e.target as HTMLFormElement).reset();
    router.refresh();
  }

  async function setTaskStatus(id: string, status: string) {
    await fetch(`/api/portal/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    router.refresh();
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-teal/10 bg-white p-5">
        <h2 className="font-display text-lg font-bold text-teal">Projects</h2>
        {canCreateProject && (
          <form onSubmit={createProject} className="mt-4 space-y-3 border-b border-teal/10 pb-4">
            <div>
              <label className={label} htmlFor="ptitle">Title</label>
              <input id="ptitle" name="title" required className={input} />
            </div>
            <div>
              <label className={label} htmlFor="pdesc">Description</label>
              <input id="pdesc" name="description" className={input} />
            </div>
            <div>
              <label className={label} htmlFor="pdue">Due</label>
              <input id="pdue" name="due_date" type="date" className={input} />
            </div>
            <button type="submit" className="rounded-full bg-teal px-4 py-2 text-xs font-semibold text-white">Add project</button>
          </form>
        )}
        <ul className="mt-4 divide-y divide-teal/10">
          {projects.map((p) => (
            <li key={p.id} className="py-3">
              <p className="font-semibold">{p.title}</p>
              <p className="text-xs text-teal-soft">{p.status}{p.due_date ? ` · due ${p.due_date}` : ''}</p>
            </li>
          ))}
          {!projects.length && <li className="py-3 text-sm text-teal-soft">No projects yet.</li>}
        </ul>
      </section>

      <section className="rounded-2xl border border-teal/10 bg-white p-5">
        <h2 className="font-display text-lg font-bold text-teal">Tasks</h2>
        <form onSubmit={createTask} className="mt-4 space-y-3 border-b border-teal/10 pb-4">
          <div>
            <label className={label} htmlFor="ttitle">Title</label>
            <input id="ttitle" name="title" required className={input} />
          </div>
          <div>
            <label className={label} htmlFor="tdue">Due</label>
            <input id="tdue" name="due_date" type="date" className={input} />
          </div>
          <div>
            <label className={label} htmlFor="tproj">Project</label>
            <select id="tproj" name="project_id" className={input}>
              <option value="">None</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
          <button type="submit" className="rounded-full bg-teal px-4 py-2 text-xs font-semibold text-white">Add task</button>
        </form>
        {msg && <p className="mt-2 text-sm text-red-700">{msg}</p>}
        <ul className="mt-4 divide-y divide-teal/10">
          {tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-semibold">{t.title}</p>
                <p className="text-xs text-teal-soft">{t.due_date || 'No due date'}</p>
              </div>
              <select
                aria-label={`Status for ${t.title}`}
                className="rounded-lg border border-teal/20 bg-white px-2 py-1 text-xs"
                value={t.status}
                onChange={(e) => setTaskStatus(t.id, e.target.value)}
              >
                {TASK_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </li>
          ))}
          {!tasks.length && <li className="py-3 text-sm text-teal-soft">No tasks yet.</li>}
        </ul>
      </section>
    </div>
  );
}
