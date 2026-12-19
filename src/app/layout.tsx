import type { Metadata } from 'next';
import { Montserrat, Lato, Cormorant_Garamond } from 'next/font/google';
import Analytics from '@/components/Analytics';
import ClickTracker from '@/components/ClickTracker';
import { SITE_URL } from '@/lib/site';
import './globals.css';

// Branding Guide faces (DESIGN.md §3): Montserrat for display and UI, Lato for
// body, Cormorant Garamond for quotes and proof numbers.
const display = Montserrat({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font-display' });
const body = Lato({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-body' });
const serif = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-serif',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'United Sikh Movement', template: '%s · United Sikh Movement' },
  description:
    "America's largest Sikh student network — helping Sikh youth excel professionally, personally, and spiritually across 40+ SSAs nationwide.",
  openGraph: { type: 'website', siteName: 'United Sikh Movement', images: ['/photos/hero.jpg'] },
  twitter: { card: 'summary_large_image', site: '@usmnetwork' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${serif.variable}`}>
      <body>
        {/* Without JavaScript the scroll reveal never runs: show everything. */}
        <noscript>
          <style>{'.reveal,.fade-up{opacity:1!important;transform:none!important;filter:none!important;clip-path:none!important}'}</style>
        </noscript>
        {children}
        <Analytics />
        <ClickTracker />
      </body>
    </html>
  );
}
