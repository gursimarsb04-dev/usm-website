import type { Metadata } from 'next';
import { Bricolage_Grotesque, Albert_Sans } from 'next/font/google';
import Nav from '@/components/Nav';
import Footer from '@/components/Footer';
import ScrollProgress from '@/components/ScrollProgress';
import Analytics from '@/components/Analytics';
import ClickTracker from '@/components/ClickTracker';
import { SITE_URL } from '@/lib/site';
import './globals.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display' });
const body = Albert_Sans({ subsets: ['latin'], variable: '--font-body' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'United Sikh Movement', template: '%s · United Sikh Movement' },
  description:
    "America's largest Sikh student network — helping Sikh youth excel professionally, personally, and spiritually across 43 SSAs nationwide.",
  openGraph: { type: 'website', siteName: 'United Sikh Movement', images: ['/photos/hero.jpg'] },
  twitter: { card: 'summary_large_image', site: '@usmnetwork' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        {/* Without JavaScript the scroll reveal never runs: show everything. */}
        <noscript>
          <style>{'.reveal,.fade-up{opacity:1!important;transform:none!important;filter:none!important;clip-path:none!important}'}</style>
        </noscript>
        <ScrollProgress />
        <Nav />
        <main>{children}</main>
        <Footer />
        <Analytics />
        <ClickTracker />
      </body>
    </html>
  );
}
