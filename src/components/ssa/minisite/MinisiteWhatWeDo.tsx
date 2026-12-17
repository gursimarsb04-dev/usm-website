import type { Chapter } from '@/lib/chapters';
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

export default function MinisiteWhatWeDo({
  chapter: c,
  content,
}: {
  chapter: Chapter;
  content: ChapterMinisiteContent;
}) {
  const own = c.details.about || c.details.description;
  const sourced = own ? null : c.research.about[0] ?? null;
  const about = own || sourced?.text || c.bio || null;
  const pillars = content.pillars ?? [];
  const highlights = content.highlights ?? [];

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Who we are</p>
      <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">What we do</h2>

      {about ? (
        <p className="mt-6 whitespace-pre-line text-lg leading-relaxed text-sc-primary/85">{about}</p>
      ) : (
        <p className="mt-6 text-lg leading-relaxed text-sc-primary/85">
          A student-run home on campus for Sikh students and anyone curious about Sikhi and Punjabi culture.
        </p>
      )}
      {sourced ? (
        <p className="mt-3 text-xs text-sc-primary/50">
          From{' '}
          <a href={sourced.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-sc-primary">
            {sourced.sourceLabel}
          </a>
        </p>
      ) : null}

      {pillars.length ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {pillars.map((p) => (
            <div key={p.title} className="rounded-2xl border-t-4 border-sc-secondary bg-sc-primary/[0.04] p-5">
              <h3 className="font-display text-lg font-semibold text-sc-primary">{p.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-sc-primary/75">{p.body}</p>
            </div>
          ))}
        </div>
      ) : null}

      {highlights.length ? (
        <ul className="mt-8 space-y-2">
          {highlights.map((h) => (
            <li key={h} className="flex gap-3 text-sc-primary/85">
              <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rotate-45 bg-sc-secondary" />
              {h}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
