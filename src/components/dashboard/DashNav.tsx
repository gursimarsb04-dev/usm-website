'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type DashNavItem = { href: string; label: string };

export default function DashNav({ items }: { items: DashNavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Dashboard" className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
      {items.map(item => {
        const active =
          item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              active
                ? 'bg-gold text-teal-ink'
                : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
