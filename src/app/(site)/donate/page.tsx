// "Give the gift of sangat" — their own Vaisakhi campaign language.
// No dollar amounts or impact math: none are verified yet (DESIGN.md source
// list). Links to dvnetwork.org fire donate_click through ClickTracker.
import { getSiteSettings } from '@/lib/sanity';
import { pageMetadata } from '@/lib/seo';
import { buttonClass } from '@/components/Button';
import { ExternalArrow } from '@/components/icons';
import { CONTACT_EMAIL, EIN } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/donate',
  title: 'Donate',
  description:
    'Give your dasvandh to Sikh students. Gifts to United Sikh Movement, a 501(c)(3), fund chapter grants, leadership retreats, free LSAT prep, and seva.',
});

const funds = [
  { title: 'Chapter grants for SSAs', body: 'Help campus SSAs run events and programs.' },
  { title: 'Leadership retreats and conferences', body: 'Bring SSA boards together to learn from each other.' },
  { title: 'Free LSAT prep and mentorship', body: 'Keep professional programs free for students.' },
  { title: 'Seva from campus to Punjab', body: 'Support student-led seva, close to home and abroad.' },
];

export default async function Donate() {
  let url = 'https://dvnetwork.org/organizations/united-sikh-movement';
  try {
    const s = await getSiteSettings();
    if (s?.dasvandhUrl) url = s.dasvandhUrl;
  } catch {}

  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto grid max-w-wrap gap-10 px-6 pb-16 pt-12 md:grid-cols-[1.3fr_1fr] md:items-end md:pb-20 md:pt-20">
          <div>
            <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-[-0.03em] md:text-6xl">
              Give the gift of <span className="shadow-[inset_0_-10px_0_theme(colors.accent.DEFAULT)]">sangat.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-on-navy">
              No Sikh student should have to build community alone — and with your support, they won&apos;t have to.
              Your dasvandh goes to students: chapter grants, retreats, free LSAT prep, and seva from campus to Punjab.
            </p>
          </div>
          <div className="md:justify-self-end">
            <a href={url} target="_blank" rel="noreferrer" className={buttonClass('accent', 'px-7 py-4 text-base')}>
              Give through Dasvandh Network
              <ExternalArrow />
            </a>
            <p className="mt-3 text-sm text-muted-on-navy">One-time or monthly. Opens dvnetwork.org.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-wrap px-6 py-14 md:py-20">
        <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-navy md:text-[40px]">What your gift supports</h2>
        <div className="mt-8 grid border-t border-ink sm:grid-cols-2 lg:grid-cols-4">
          {funds.map((f, i) => (
            <article key={f.title} className={`border-b border-rule py-6 lg:border-b-0 lg:pr-6 ${i ? 'lg:border-l lg:pl-6' : ''}`}>
              <h3 className="font-display text-lg font-semibold text-ink">{f.title}</h3>
              <p className="mt-2 text-muted">{f.body}</p>
            </article>
          ))}
        </div>

        <div className="mt-16 grid gap-10 md:grid-cols-2">
          <div className="rounded-panel bg-stone p-6 md:p-8">
            <h2 className="font-display text-xl font-bold text-navy">Tax-deductible</h2>
            <p className="mt-2 leading-relaxed text-muted">
              United Sikh Movement is a registered 501(c)(3) nonprofit, EIN <span className="tabular text-ink">{EIN}</span>.
              Contributions are tax-deductible and processed securely by the Dasvandh Network.
            </p>
          </div>
          <div className="rounded-panel bg-stone p-6 md:p-8">
            <h2 className="font-display text-xl font-bold text-navy">Fundraising for your SSA?</h2>
            <p className="mt-2 leading-relaxed text-muted">
              Campus SSAs can fundraise under USM&apos;s EIN through fiscal sponsorship, so donors to your chapter get a
              tax receipt.{' '}
              <a href={`mailto:${CONTACT_EMAIL}?subject=Fiscal%20sponsorship%20for%20our%20SSA`} className="font-semibold text-brand-hover underline underline-offset-2 hover:text-navy">
                Email us to set it up
              </a>
              .
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
