import type { Chapter } from '@/lib/chapters';

const DEFAULT_WELCOME =
  'New to campus? You’re welcome here — come to a meeting, say hi on Instagram, or jump into the next event. No experience required.';

export default function ChapterWelcome({ chapter: c }: { chapter: Chapter }) {
  const text = c.details.welcome_text || DEFAULT_WELCOME;
  const join = c.details.join_url;

  return (
    <section className="rounded-2xl bg-gradient-to-br from-teal to-teal-ink px-5 py-6 text-white">
      <h2 className="font-display text-xl font-bold">New here?</h2>
      <p className="mt-2 text-sm leading-relaxed text-white/85">{text}</p>
      {join ? (
        <a
          href={join}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex rounded-full bg-gold px-5 py-2.5 font-display text-sm font-semibold text-teal-ink transition-colors hover:bg-gold-deep"
        >
          Join us
        </a>
      ) : c.instagram ? (
        <a
          href={c.instagram.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex rounded-full bg-gold px-5 py-2.5 font-display text-sm font-semibold text-teal-ink transition-colors hover:bg-gold-deep"
        >
          Say hi on Instagram
        </a>
      ) : null}
    </section>
  );
}
