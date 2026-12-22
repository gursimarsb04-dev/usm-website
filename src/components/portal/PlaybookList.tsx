import Badge from '@/components/dashboard/Badge';
import { PlaybookStatus, StartPlaybook } from './PlaybookActions';

export type Playbook = {
  id: string; slug: string; title: string; description: string | null; anchor_label: string; audience: string; status: string;
  playbook_steps: { position: number; title: string; offset_days: number; owner_role: string | null }[];
};

const offset = (d: number, anchor: string) =>
  d === 0 ? `on the ${anchor.toLowerCase()}` : `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} ${d < 0 ? 'before' : 'after'}`;

export default function PlaybookList({
  playbooks, chapters, fixedSsaId, isDirector,
}: { playbooks: Playbook[]; chapters?: { id: string; name: string }[]; fixedSsaId?: string; isDirector?: boolean }) {
  if (!playbooks.length) return <p className="text-sm text-teal-soft">No playbooks available yet.</p>;
  return (
    <div className="space-y-6">
      {playbooks.map((p) => (
        <section key={p.id} className="rounded-panel border border-teal/10 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-teal">{p.title}</h2>
              {p.description && <p className="mt-1 max-w-2xl text-sm text-teal-soft">{p.description}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={p.status === 'published' ? 'good' : 'warn'}>{p.status}</Badge>
              <Badge>{p.audience === 'chapter' ? 'for chapters' : 'for staff'}</Badge>
              {isDirector && <PlaybookStatus id={p.id} status={p.status} />}
            </div>
          </div>
          <ol className="mt-4 space-y-1.5 text-sm">
            {[...p.playbook_steps].sort((a, b) => a.position - b.position).map((s) => (
              <li key={s.position} className="flex flex-wrap justify-between gap-3 border-b border-teal/5 pb-1.5">
                <span>{s.position}. {s.title}</span>
                <span className="text-xs text-teal-soft">
                  {offset(s.offset_days, p.anchor_label)}
                  {s.owner_role && s.owner_role !== 'starter' ? ` · ${s.owner_role.replace(/_/g, ' ')}` : ''}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-4 border-t border-teal/10 pt-4">
            <StartPlaybook
              id={p.id}
              anchorLabel={p.anchor_label}
              chapters={chapters}
              fixedSsaId={fixedSsaId}
              disabled={p.status === 'draft' && !isDirector ? 'A director needs to publish this playbook before it can be started.' : undefined}
            />
          </div>
        </section>
      ))}
    </div>
  );
}
