import Link from 'next/link';
import DashNav, { type DashNavItem } from './DashNav';
import type { DashboardRole } from '@/lib/dashboard';

const NAV: (DashNavItem & { directorOnly?: boolean })[] = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/projects', label: 'Projects' },
  { href: '/dashboard/chapters', label: 'Chapters' },
  { href: '/dashboard/grants', label: 'Grants' },
  { href: '/dashboard/donors', label: 'Donors', directorOnly: true },
  { href: '/dashboard/email', label: 'Email' },
  { href: '/dashboard/ads', label: 'Ads' },
  { href: '/dashboard/ai', label: 'AI helpers' },
];

// Full-viewport shell layered over the root layout, so the public Nav/Footer
// are hidden behind it without restructuring the root layout.
export default function DashboardShell({
  role,
  name,
  children,
}: {
  role?: DashboardRole;
  name?: string | null;
  children: React.ReactNode;
}) {
  const items = NAV.filter(i => !i.directorOnly || role === 'director');
  return (
    <div className="fixed inset-0 z-[80] flex flex-col lg:flex-row bg-sand text-teal-ink">
      <aside className="shrink-0 bg-teal-ink text-white lg:w-60 lg:flex lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:py-6">
          <Link href="/dashboard" className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 rotate-45 bg-gold" aria-hidden />
            <span className="font-display text-lg font-bold">USM Dashboard</span>
          </Link>
          <Link href="/" className="text-xs text-white/60 hover:text-gold lg:hidden">Public site</Link>
        </div>
        <div className="px-3 pb-3 lg:px-3 lg:flex-1">
          <DashNav items={items} />
        </div>
        <div className="hidden lg:block border-t border-white/10 px-5 py-4 text-xs text-white/70">
          {role && (
            <p className="mb-1">
              <span className="font-semibold text-gold capitalize">{role}</span>
              {name ? ` · ${name}` : ''}
            </p>
          )}
          <Link href="/" className="hover:text-gold">← Back to public site</Link>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}
