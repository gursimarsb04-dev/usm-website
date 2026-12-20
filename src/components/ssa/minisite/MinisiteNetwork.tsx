import Link from 'next/link';
import FadeUp from '@/components/FadeUp';
import type { Chapter } from '@/lib/chapters';
import { mainOriginForChapterRequest, usmHref } from '@/lib/chapter-request';
import { ArrowRight } from '@/components/icons';

const PROGRAMS = [
  { title: '13Hacks', body: 'The Sikh hackathon', href: '/programs/hackathon' },
  { title: 'Camp Kudrat', body: 'Sikhi in the outdoors', href: '/programs/camp-kudrat' },
  { title: 'Safal Summit', body: 'Careers and mentorship', href: '/programs/safal-summit' },
];

export default function MinisiteNetwork({ chapter: c, nearby }: { chapter: Chapter; nearby: Chapter[] }) {
  const origin = mainOriginForChapterRequest();
  const near = nearby.slice(0, 3);

  return (
    <section className="mx-auto max-w-wrap px-5 py-14 sm:px-8 lg:py-20">
      <FadeUp>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Part of something bigger</p>
        <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold text-sc-primary">
          {c.displayName} is one of 40+ SSAs in the United Sikh Movement network
        </h2>
      </FadeUp>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        {near.length ? (
          <FadeUp>
            <h3 className="text-sm font-semibold text-stone-500">Nearby chapters</h3>
            <ul className="mt-3 space-y-2">
              {near.map((n) => (
                <li key={n.slug}>
                  <Link
                    href={usmHref(`/ssas/${n.slug}`, origin)}
                    className="flex items-center gap-3 rounded-panel border border-sc-primary/10 px-4 py-3 transition-colors hover:border-sc-primary/30"
                  >
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal text-xs font-bold text-gold">
                      {n.initials}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-sc-primary">{n.displayName}</span>
                      <span className="block truncate text-sm text-stone-500">{n.school}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href={usmHref('/ssas', origin)} className="mt-4 inline-block text-sm font-semibold text-sc-primary underline decoration-sc-primary/30 decoration-2 underline-offset-4">
              Find an SSA near you
            </Link>
          </FadeUp>
        ) : null}

        <FadeUp delay={100}>
          <h3 className="text-sm font-semibold text-stone-500">USM programs open to members</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
            {PROGRAMS.map((p) => (
              <li key={p.href}>
                <Link
                  href={usmHref(p.href, origin)}
                  className="flex items-center justify-between gap-3 rounded-panel bg-sc-primary/[0.04] px-4 py-3 transition-colors hover:bg-sc-primary/[0.08]"
                >
                  <span>
                    <span className="block font-semibold text-sc-primary">{p.title}</span>
                    <span className="block text-sm text-stone-500">{p.body}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-stone-400" />
                </Link>
              </li>
            ))}
          </ul>
        </FadeUp>
      </div>
    </section>
  );
}
