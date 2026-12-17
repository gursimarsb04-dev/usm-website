import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

export default function MinisiteStats({ stats }: { stats: ChapterMinisiteContent['stats'] }) {
  if (!stats?.length) return null;
  return (
    <section aria-label="At a glance" className="border-b border-sc-primary/10 bg-white">
      <dl className="mx-auto grid max-w-wrap grid-cols-2 gap-px bg-sc-primary/10 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-white px-5 py-6 sm:px-8 sm:py-8">
            <dd className="font-display text-3xl font-bold tracking-tight text-sc-primary sm:text-4xl">{s.value}</dd>
            <dt className="mt-1 text-sm text-sc-primary/60">{s.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
