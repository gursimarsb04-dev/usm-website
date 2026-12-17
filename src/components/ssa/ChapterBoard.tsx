import type { Chapter } from '@/lib/chapters';

export default function ChapterBoard({ chapter: c }: { chapter: Chapter }) {
  const leaders = c.details.board_members;
  if (!c.details.leaders_confirmed || leaders.length === 0) return null;

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-teal">Chapter board</h2>
      <ul className="mt-3 space-y-2">
        {leaders.map((b, i) => (
          <li key={`${b.name}-${i}`} className="flex items-baseline justify-between gap-3 rounded-xl bg-white px-4 py-3 border border-teal/10">
            <span className="font-medium text-teal-ink">{b.name}</span>
            {b.role ? <span className="shrink-0 text-xs text-teal-soft">{b.role}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
