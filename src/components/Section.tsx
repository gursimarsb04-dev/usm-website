// Consistent vertical rhythm + heading hierarchy.
//
// Section padding was previously split across py-14 / py-16 / py-20 / py-24 with
// no rule, so the page cadence wobbled. Two sizes only:
//   default → py-20  (standard content section)
//   feature → py-24  (hero-adjacent / emotional beats: pillars, final CTA)
//
// Type scale (use these rather than ad-hoc sizes — text-5xl and text-3xl were
// each used 27x for *different* heading levels before this):
//   h1 page title    → text-4xl md:text-5xl
//   h2 section head  → text-3xl md:text-4xl   (`size="lg"` for statement beats)
//   h3 card title    → text-xl
//   eyebrow          → text-xs uppercase tracking-widest

type Tone = 'sand' | 'mist' | 'white' | 'teal' | 'gold';

const TONES: Record<Tone, string> = {
  sand: 'bg-cream',
  gold: 'bg-accent text-navy',
  mist: 'bg-stone',
  white: 'bg-white',
  teal: 'bg-navy text-white',
};

export function Section({
  tone = 'sand',
  size = 'default',
  className = '',
  children,
}: {
  tone?: Tone;
  size?: 'default' | 'feature';
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${size === 'feature' ? 'py-16 md:py-24' : 'py-14 md:py-20'} ${TONES[tone]} ${className}`}>
      <div className="mx-auto max-w-wrap px-6">{children}</div>
    </section>
  );
}

/**
 * Small label above a heading. The refresh drops uppercase kickers (DESIGN.md
 * craft rules), so this is now a plain sentence-case label. Prefer no label.
 */
export function Eyebrow({
  children,
  inverse = false,
  className = '',
}: {
  children: React.ReactNode;
  inverse?: boolean;
  className?: string;
}) {
  return (
    <p
      className={`font-display text-sm font-semibold ${inverse ? 'text-accent' : 'text-brand'} ${className}`}
    >
      {children}
    </p>
  );
}

/**
 * Standard page title + intro. Repeated near-identically on ~10 pages before
 * this (`text-5xl` flat, which is oversized on small phones) — `text-4xl
 * md:text-5xl` keeps the impact on desktop without overflowing mobile.
 */
export function PageHeader({
  title,
  intro,
  className = '',
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={className}>
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] text-navy md:text-5xl">{title}</h1>
      {intro && <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{intro}</p>}
      {children}
    </div>
  );
}

export function SectionHeading({
  children,
  size = 'default',
  inverse = false,
  className = '',
}: {
  children: React.ReactNode;
  /** `lg` for statement beats (pillar headlines, final CTA). */
  size?: 'default' | 'lg';
  inverse?: boolean;
  className?: string;
}) {
  return (
    <h2
      className={`font-display font-bold tracking-[-0.02em] ${
        size === 'lg' ? 'text-4xl md:text-5xl' : 'text-3xl md:text-[40px]'
      } ${inverse ? 'text-white' : 'text-navy'} ${className}`}
    >
      {children}
    </h2>
  );
}
