import type { Chapter } from '@/lib/chapters';
import type { ChapterMinisiteContent, Pillar } from '@/lib/chapter-minisite';

// Simple line icons per USM pillar.
const ICONS: Record<Pillar, React.ReactNode> = {
  sikhi: <path d="M12 3c-3 4-3 8 0 11 3-3 3-7 0-11Zm-7 9c0 4 3 7 7 7s7-3 7-7M12 19v2" />,
  professional: <path d="M8 7V5h8v2M4 7h16v12H4zM4 12h16" />,
  community: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3 3-5 6-5s6 2 6 5m0-5c3 0 8 1 8 5" />,
};

export default function MinisiteWhatWeDo({
  chapter: c,
  content,
}: {
  chapter: Chapter;
  content: ChapterMinisiteContent;
}) {
  const own = c.details.about || c.details.description;
  const sourced = own ? null : c.research.about[0] ?? null;
  // "Our story" carries the about text when the content file has one.
  const about = content.story ? null : own || sourced?.text || c.bio || null;
  const pillars = content.pillars ?? [];

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sc-primary/60">Who we are</p>
      <h2 className="mt-2 font-display text-3xl font-bold text-sc-primary">What we do</h2>

      {about ? (
        <>
          <p className="mt-6 whitespace-pre-line text-lg leading-relaxed text-sc-primary/85">{about}</p>
          {sourced ? (
            <p className="mt-3 text-xs text-sc-primary/50">
              From{' '}
              <a href={sourced.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-sc-primary">
                {sourced.sourceLabel}
              </a>
            </p>
          ) : null}
        </>
      ) : null}

      {!about && !pillars.length ? (
        <p className="mt-6 text-lg leading-relaxed text-sc-primary/85">
          A student-run home on campus for Sikh students and anyone curious about Sikhi and Punjabi culture.
        </p>
      ) : null}

      {pillars.length ? (
        <div className="mt-6 grid gap-4">
          {pillars.map((p) => (
            <div key={p.title} className="flex gap-4 rounded-2xl border border-sc-primary/10 p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sc-secondary text-sc-on-secondary">
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[p.pillar]}
                </svg>
              </span>
              <div>
                <h3 className="font-display text-lg font-semibold text-sc-primary">{p.title}</h3>
                <p className="mt-1 leading-relaxed text-sc-primary/75">{p.body}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
