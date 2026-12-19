'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import BrandMark from './BrandMark';
import { MenuIcon, CloseIcon } from './icons';

// Header (DESIGN.md §5): navy bar, white logo chip, five wayfinding links and a
// yellow Donate button that stays visible at every width. Everything else lives
// in the menu and the footer.
const primaryLinks = [
  { href: '/ssas', label: 'Chapters' },
  { href: '/resources', label: 'SSA Hub' },
  { href: '/events', label: 'Events' },
  { href: '/programs', label: 'Programs' },
  { href: '/about', label: 'About' },
];
const menuLinks = [
  ...primaryLinks,
  { href: '/start-an-ssa', label: 'Start an SSA' },
  { href: '/news', label: 'Blog' },
  { href: '/opportunities', label: 'Opportunities' },
  { href: '/contact', label: 'Contact' },
  { href: '/login', label: 'Chapter login' },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (href: string) => pathname === href || pathname?.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-navy text-white">
      <nav aria-label="Main" className="mx-auto flex max-w-wrap items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="flex shrink-0 items-center rounded-btn bg-white px-2 py-1" aria-label="United Sikh Movement home">
          <BrandMark className="h-9 w-auto" />
        </Link>

        <div className="flex items-center gap-7 font-display text-sm font-medium">
          {primaryLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isActive(l.href) ? 'page' : undefined}
              className={`hidden whitespace-nowrap transition-colors hover:text-accent lg:inline ${isActive(l.href) ? 'text-accent' : 'text-white'}`}
            >
              {l.label}
            </Link>
          ))}
          <Link
            href="/donate"
            className="rounded-btn bg-accent px-5 py-2.5 font-semibold text-navy transition-colors hover:bg-accent-hover"
          >
            Donate
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="site-menu"
            className="inline-flex h-11 w-11 items-center justify-center rounded-btn border border-white/40 text-white hover:bg-white/10 lg:hidden"
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </nav>

      {open && (
        <div id="site-menu" className="border-b border-white/10 bg-navy lg:hidden">
          <ul className="mx-auto grid max-w-wrap gap-1 px-6 py-4 font-display">
            {menuLinks.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={isActive(l.href) ? 'page' : undefined}
                  className="block rounded-btn px-2 py-3 font-medium text-white hover:bg-white/10"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}
