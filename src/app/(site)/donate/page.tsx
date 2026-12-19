// "Give the gift of sangat" — their own Vaisakhi campaign language.
import FadeUp from '@/components/FadeUp';
import { getSiteSettings } from '@/lib/sanity';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  path: '/donate',
  title: 'Donate',
  description:
    'Give your dasvandh to Sikh students. Gifts to United Sikh Movement, a 501(c)(3), fund chapter grants, leadership retreats, free LSAT prep, and seva.',
});

// What gifts fund. No dollar amounts: none are verified yet.
const funds = [
  'Chapter grants for SSAs',
  'Leadership retreats and conferences',
  'Free LSAT prep and mentorship',
  'Seva from campus to Punjab',
];

export default async function Donate() {
  let url = 'https://dvnetwork.org/organizations/united-sikh-movement';
  try {
    const s = await getSiteSettings();
    if (s?.dasvandhUrl) url = s.dasvandhUrl;
  } catch {}

  return (
    <div className="mx-auto max-w-2xl px-5 py-20">
      <FadeUp className="text-center">
        <p className="text-brand font-display tracking-widest uppercase text-xs">Dasvandh, in action</p>
        <h1 className="font-display text-5xl font-bold text-teal mt-3">
          Give the gift of sangat.
        </h1>
        <p className="mt-5 text-lg text-teal-ink/75 leading-relaxed">
          No Sikh student should have to build community alone — and with your
          support, they won't have to. Your dasvandh goes to students: chapter
          grants, retreats, free LSAT prep, and seva from campus to Punjab.
        </p>
      </FadeUp>

      <FadeUp className="mt-10 space-y-3">
        {funds.map((f) => (
          <div key={f} className="rounded-2xl bg-white border border-teal/10 p-5">
            <p className="font-display font-semibold text-teal">{f}</p>
          </div>
        ))}
      </FadeUp>

      <FadeUp className="mt-10 text-center">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-block rounded-full bg-gold px-10 py-4 font-display font-semibold text-lg text-teal-ink hover:bg-gold-deep transition-colors"
        >
          Give through Dasvandh Network
        </a>
        <p className="mt-5 text-sm text-teal-soft">
          USM is a registered 501(c)(3). Contributions are tax-deductible and
          processed securely by the Dasvandh Network.
        </p>
      </FadeUp>
    </div>
  );
}
