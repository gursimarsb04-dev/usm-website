import Link from 'next/link';
import SocialLinks from './SocialLinks';
import BrandMark from './BrandMark';
import NewsletterSignup from './NewsletterSignup';
import { ExternalArrow } from './icons';
import { EIN, CONTACT_EMAIL, SSA_COLLECTIVE_FORM_URL } from '@/lib/site';

// Footer (DESIGN.md §5): email band, then navy-deep link columns and the legal
// line donors look for (501(c)(3), EIN, how donations are processed).
type FooterLink = { label: string; href: string; external?: boolean };
const COLUMNS: { heading: string; links: FooterLink[] }[] = [
  {
    heading: 'Find',
    links: [
      { label: 'Find an SSA', href: '/ssas' },
      { label: 'SSA Hub', href: '/resources' },
      { label: 'Start an SSA', href: '/start-an-ssa' },
      { label: 'Events', href: '/events' },
    ],
  },
  {
    heading: 'Organization',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Programs', href: '/programs' },
      { label: 'Blog', href: '/news' },
      { label: 'Gallery', href: '/gallery' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    heading: 'Get involved',
    links: [
      { label: 'Donate', href: '/donate' },
      // Becomes the native /join-network form in Step 4b.
      { label: 'Join the network', href: SSA_COLLECTIVE_FORM_URL, external: true },
      { label: 'Partner with us', href: '/partners' },
      { label: 'Opportunities', href: '/opportunities' },
      { label: 'Chapter login', href: '/login' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="mt-24 text-white">
      <section id="newsletter" aria-labelledby="footer-signup" className="scroll-mt-24 bg-navy">
        <div className="mx-auto grid max-w-wrap items-center gap-8 px-6 py-14 lg:grid-cols-2">
          <div>
            <h2 id="footer-signup" className="font-display text-3xl font-bold leading-tight tracking-tight">
              Get the good stuff, <span className="font-serif text-[2.2rem] font-semibold italic text-accent">monthly.</span>
            </h2>
            <p className="mt-3 max-w-md leading-relaxed text-muted-on-navy">
              One email a month: events, scholarships and SSA wins. Unsubscribe anytime.
            </p>
          </div>
          <NewsletterSignup source="footer" />
        </div>
      </section>

      <div className="bg-navy-deep text-muted-on-navy">
        <div className="mx-auto grid max-w-wrap gap-10 px-6 pb-10 pt-16 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex rounded-btn bg-white px-2 py-1" aria-label="United Sikh Movement home">
              <BrandMark className="h-10 w-auto" />
            </Link>
            <p className="mt-4 max-w-xs text-[15px] leading-relaxed">
              A national home for campus Sikh Student Associations, built by Sikh students since 2014.
            </p>
            <SocialLinks className="mt-6" />
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8">
            {COLUMNS.map((col) => (
              <nav key={col.heading} aria-label={col.heading}>
                <h3 className="mb-4 font-display text-sm font-semibold text-white">{col.heading}</h3>
                <ul className="space-y-2.5 text-[15px]">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.external ? (
                        <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-white hover:underline">
                          {l.label}
                          <ExternalArrow className="h-3.5 w-3.5" />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      ) : (
                        <Link href={l.href} className="hover:text-white hover:underline">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mx-auto flex max-w-wrap flex-col justify-between gap-3 border-t border-white/10 px-6 py-6 text-[13px] text-muted-on-navy/80 sm:flex-row">
          <span>
            © {new Date().getFullYear()} United Sikh Movement · a 501(c)(3) nonprofit · EIN {EIN} · Donations processed by Dasvandh Network
          </span>
          <span className="flex gap-5">
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-white hover:underline">{CONTACT_EMAIL}</a>
            <Link href="/privacy" className="hover:text-white hover:underline">Privacy</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
