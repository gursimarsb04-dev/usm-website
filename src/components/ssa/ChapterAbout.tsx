import type { Chapter } from '@/lib/chapters';

const WHAT_IS_SSA =
  'A Sikh Student Association is a student-run group on campus for Sikh students and anyone curious about Sikhi and Punjabi culture.';

export default function ChapterAbout({ chapter: c }: { chapter: Chapter }) {
  const d = c.details;
  const ownAbout = d.about || d.description;
  const research = c.research.about;
  const hasContent = !!(ownAbout || research.length || c.bio);

  if (!hasContent) {
    return (
      <section>
        <h2 className="font-display text-xl font-bold text-teal">About</h2>
        <p className="mt-3 leading-relaxed text-teal-ink/80">{WHAT_IS_SSA}</p>
      </section>
    );
  }

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-teal">About</h2>

      {ownAbout ? (
        <p className="mt-3 whitespace-pre-line leading-relaxed text-teal-ink/85">{ownAbout}</p>
      ) : null}

      {!ownAbout &&
        research.map((a) => (
          <div key={a.sourceUrl + a.text.slice(0, 24)} className="mt-3">
            <p className="leading-relaxed text-teal-ink/85">{a.text}</p>
            <p className="mt-1.5 text-xs text-teal-soft">
              Source:{' '}
              <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-teal">
                {a.sourceLabel}
              </a>
            </p>
          </div>
        ))}

      {!ownAbout && !research.length && c.bio ? (
        <div className="mt-3">
          <p className="whitespace-pre-line leading-relaxed text-teal-ink/85">{c.bio}</p>
          {c.instagram ? (
            <p className="mt-1.5 text-xs text-teal-soft">
              From Instagram{' '}
              <a href={c.instagram.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-teal">
                @{c.instagram.handle}
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
