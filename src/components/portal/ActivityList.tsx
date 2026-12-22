import { fmtDate } from '@/lib/dashboard';

export type ActivityRow = { id: string; verb: string; summary: string; created_at: string; actor_id: string | null };

export default function ActivityList({ rows, people = {} }: { rows: ActivityRow[]; people?: Record<string, string> }) {
  if (!rows.length) return <p className="text-sm text-teal-soft">No activity yet.</p>;
  return (
    <ol className="space-y-2 text-sm">
      {rows.map((a) => (
        <li key={a.id} className="border-l-2 border-teal/15 pl-3">
          <p className="text-teal-ink">{a.summary}</p>
          <p className="text-xs text-teal-soft">
            {fmtDate(a.created_at)}{a.actor_id && people[a.actor_id] ? ` · ${people[a.actor_id]}` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}
