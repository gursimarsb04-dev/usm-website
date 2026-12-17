'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/ssa', label: 'Home' },
  { href: '/ssa/help', label: 'Request help' },
  { href: '/ssa/events', label: 'Events' },
  { href: '/ssa/content', label: 'Page content' },
  { href: '/ssa/ai', label: 'Message USM AI' },
];

export default function PortalNav({ slug }: { slug: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Leader dashboard" className="flex flex-wrap items-center gap-1 text-sm">
      {ITEMS.map((i) => {
        const active = i.href === '/ssa' ? path === '/ssa' : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? 'page' : undefined}
            className={`rounded-full px-4 py-2 font-semibold transition-colors ${
              active ? 'bg-teal text-white' : 'text-teal hover:bg-mist'
            }`}
          >
            {i.label}
          </Link>
        );
      })}
      <Link href={`/ssa/${slug}`} className="ml-auto rounded-full px-4 py-2 font-semibold text-teal-soft underline decoration-gold underline-offset-4">
        View public page
      </Link>
    </nav>
  );
}
