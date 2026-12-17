import type { Chapter } from '@/lib/chapters';

export default function ChapterQuickFacts({ chapter: c }: { chapter: Chapter }) {
  const d = c.details;
  const founded =
    d.founded_year
      ? String(d.founded_year)
      : c.research.facts.find((f) => f.label === 'Established')?.value ?? null;

  const facts = [
    d.meets_when ? { label: 'Meets', value: d.meets_when } : null,
    d.meets_where ? { label: 'Where', value: d.meets_where } : null,
    founded ? { label: 'Established', value: founded } : null,
  ].filter(Boolean) as { label: string; value: string }[];

  if (!facts.length) return null;

  return (
    <section className="rounded-2xl border border-teal/10 bg-white/80 px-4 py-3">
      <dl className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(facts.length, 3)}, minmax(0, 1fr))` }}>
        {facts.map((f) => (
          <div key={f.label} className="min-w-0 text-center">
            <dt className="text-[10px] font-semibold uppercase tracking-widest text-teal-soft">{f.label}</dt>
            <dd className="mt-0.5 truncate font-display text-sm font-semibold text-teal-ink">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
