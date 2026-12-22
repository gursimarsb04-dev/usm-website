'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PRIORITIES } from '@/lib/work';

const input = 'mt-1 w-full rounded-xl border border-teal/20 bg-white px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-teal-soft';

/** Create forms for projects (directors) and tasks (anyone with work access). */
export default function ProjectsClient({
  projects,
  canCreateProject,
  userId,
  ssaId,
  defaultProjectId,
}: {
  projects: { id: string; title: string }[];
  tasks?: unknown[];
  canCreateProject: boolean;
  userId: string;
  ssaId?: string;
  defaultProjectId?: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);

  async function post(url: string, body: Record<string, unknown>, form: HTMLFormElement) {
    setMsg(null);
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(data.error || 'Failed');
    form.reset();
    router.refresh();
  }

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      {canCreateProject && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            post('/api/portal/projects', {
              title: fd.get('title'), description: fd.get('description'), due_date: fd.get('due_date'),
              priority: fd.get('priority'), status: 'active', ssa_id: ssaId,
            }, e.currentTarget);
          }}
          className="space-y-3 rounded-panel border border-teal/10 bg-white p-5"
        >
          <h2 className="font-display text-lg font-semibold text-teal">New project</h2>
          <div><label className={label} htmlFor="ptitle">Title</label><input id="ptitle" name="title" required maxLength={200} className={input} /></div>
          <div><label className={label} htmlFor="pdesc">Description</label><input id="pdesc" name="description" className={input} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label} htmlFor="pdue">Due</label><input id="pdue" name="due_date" type="date" className={input} /></div>
            <div><label className={label} htmlFor="pprio">Priority</label>
              <select id="pprio" name="priority" defaultValue="normal" className={input}>
                {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </div>
          </div>
          <button type="submit" className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">Add project</button>
        </form>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          post('/api/portal/tasks', {
            title: fd.get('title'), due_date: fd.get('due_date'), project_id: fd.get('project_id') || null,
            priority: fd.get('priority'), owner_id: userId, status: 'todo', ssa_id: ssaId,
          }, e.currentTarget);
        }}
        className="space-y-3 rounded-panel border border-teal/10 bg-white p-5"
      >
        <h2 className="font-display text-lg font-semibold text-teal">New task</h2>
        <div><label className={label} htmlFor="ttitle">Title</label><input id="ttitle" name="title" required maxLength={200} className={input} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label} htmlFor="tdue">Due</label><input id="tdue" name="due_date" type="date" className={input} /></div>
          <div><label className={label} htmlFor="tprio">Priority</label>
            <select id="tprio" name="priority" defaultValue="normal" className={input}>
              {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </div>
        </div>
        <div><label className={label} htmlFor="tproj">Project</label>
          <select id="tproj" name="project_id" defaultValue={defaultProjectId ?? ''} className={input}>
            <option value="">None</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </div>
        <button type="submit" className="rounded-btn bg-teal px-4 py-2 text-xs font-semibold text-white">Add task</button>
        {msg && <p className="text-sm text-red-700">{msg}</p>}
      </form>
    </div>
  );
}
