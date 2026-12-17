import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

export default function MinisiteStats({ stats }: { stats: ChapterMinisiteContent['stats'] }) {
  if (!stats?.length) return null;
  const cols = ['', 'sm:grid-cols-1', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4'][Math.min(stats.length, 4)];
  return (
    <section aria-label="At a glance" className="border-b border-sc-primary/10 bg-white">
      <dl className={`mx-auto grid max-w-wrap gap-px bg-sc-primary/10 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1 ${stats.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${cols}`}>
        {stats.map((s) => (
          <div key={s.label} className="bg-white px-5 py-6 sm:px-8 sm:py-8">
            <dd className="font-display text-3xl font-bold tracking-tight text-sc-primary sm:text-4xl">{s.value}</dd>
            <dt className="mt-1 text-sm text-stone-500">{s.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
