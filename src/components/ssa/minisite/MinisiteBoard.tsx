import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';

/** Names and roles only — never contact details (see ssa-page-content.ts). */
export default function MinisiteBoard({ chapter: c }: { chapter: Chapter }) {
  const leaders = c.details.board_members;
  if (!c.details.leaders_confirmed || leaders.length === 0) return null;

  return (
    <section className="mx-auto max-w-wrap px-5 py-14 sm:px-8 lg:py-20">
      <FadeUp>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">The people</p>
        <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">Meet the board</h2>
        <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {leaders.map((b, i) => (
            <li key={`${b.name}-${i}`} className="rounded-panel border border-sc-primary/10 p-5 text-center">
              <span
                aria-hidden
                className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sc-secondary font-display text-lg font-bold text-sc-on-secondary ring-1 ring-sc-primary/25"
              >
                {b.name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <p className="mt-3 font-display font-semibold text-sc-primary">{b.name}</p>
              {b.role ? <p className="text-sm text-stone-500">{b.role}</p> : null}
            </li>
          ))}
        </ul>
      </FadeUp>
    </section>
  );
}
