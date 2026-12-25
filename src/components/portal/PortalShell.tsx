'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { PortalRole } from '@/lib/portal';
import { AskButton, AskPanel, AskProvider, AskRoom } from './AskUsm';

type NavItem = { href: string; label: string; match?: 'exact' | 'prefix'; also?: string[] };

// Only what the director works in every week. Everything else still works at its own address and is
// listed under Settings ("More tools").
const DIRECTOR_NAV: NavItem[] = [
  { href: '/portal/drafts', label: 'Drafts' },
  { href: '/portal/dashboards', label: 'Dashboards', also: ['/portal/d', '/portal/command'] },
  { href: '/portal/ask', label: 'Ask' },
  { href: '/portal/review', label: 'Review' },
  { href: '/portal/grants', label: 'Grants' },
  { href: '/portal/chapters', label: 'Chapters' },
  { href: '/portal/settings', label: 'Settings' },
];

const SEVADAAR_NAV: NavItem[] = [
  { href: '/portal/me', label: 'My week' },
  { href: '/portal/ask', label: 'Ask' },
  { href: '/portal/projects', label: 'Projects' },
  { href: '/portal/dashboards', label: 'Dashboards' },
  { href: '/portal/playbooks', label: 'Playbooks' },
  { href: '/portal/review', label: 'Review' },
  { href: '/portal/grants', label: 'Grants' },
  { href: '/portal/people', label: 'People' },
  { href: '/portal/orgs', label: 'Orgs' },
  { href: '/portal/resources', label: 'Resources' },
  { href: '/portal/start', label: 'Start here' },
  { href: '/portal/settings', label: 'Settings' },
];

const LEADER_TABS: NavItem[] = [
  { href: '/portal/chapter', label: 'Home', match: 'exact' },
  { href: '/portal/chapter/events', label: 'Events' },
  { href: '/portal/chapter/plans', label: 'Plans' },
  { href: '/portal/chapter/my-page', label: 'My page' },
  { href: '/portal/chapter/members', label: 'Members' },
  { href: '/portal/chapter/email', label: 'Email' },
  { href: '/portal/chapter/wrapped', label: 'Wrapped' },
  { href: '/portal/chapter/help', label: 'Help' },
  { href: '/portal/chapter/resources', label: 'Resources' },
  { href: '/portal/start', label: 'Start here' },
];

function active(pathname: string, item: NavItem) {
  if (item.match === 'exact') return pathname === item.href;
  if (item.href === '/portal/me') return pathname === '/portal' || pathname.startsWith('/portal/me');
  if (item.href === '/portal/chapter') return pathname === '/portal/chapter';
  return [item.href, ...(item.also ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
}

export default function PortalShell({
  role,
  name,
  chapterName,
  sikhiReviewer = false,
  children,
}: {
  role: PortalRole;
  name?: string | null;
  chapterName?: string | null;
  /** A sevadaar who reviews Sikhi content also gets Drafts, for the posts waiting on them. */
  sikhiReviewer?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/portal';
  const isLeader = role === 'ssa_leader';
  const nav = role === 'director' ? DIRECTOR_NAV : role === 'sevadaar' ? [...(sikhiReviewer ? DIRECTOR_NAV.slice(0, 1) : []), ...SEVADAAR_NAV] : LEADER_TABS;
  const title = isLeader ? chapterName || 'Chapter portal' : 'USM Portal';

  const shell = (
    <div className="fixed inset-0 z-[80] flex flex-col bg-sand text-teal-ink">
      <header className="shrink-0 border-b border-teal/10 bg-teal-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/portal" className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rotate-45 bg-gold" aria-hidden />
            <span className="font-display text-lg font-bold">{title}</span>
          </Link>
          <div className="flex items-center gap-3 text-xs text-white/70">
            <span className="hidden sm:inline">
              <span className="font-semibold capitalize text-gold">{role.replace('_', ' ')}</span>
              {name ? ` · ${name}` : ''}
            </span>
            {!isLeader && <AskButton />}
            <Link href="/" className={`hover:text-gold ${isLeader ? '' : 'hidden sm:inline'}`}>
              Public site
            </Link>
            {/* A form, not a Link: Next prefetches Links, and prefetching a sign-out URL signs the user out. */}
            <form action="/logout" method="post">
              <button type="submit" className="rounded-btn border border-white/20 px-3 py-1 hover:border-gold hover:text-gold">
                Sign out
              </button>
            </form>
          </div>
        </div>
        {!isLeader && (
          <nav aria-label="Portal" className="mx-auto hidden max-w-6xl gap-1 overflow-x-auto px-4 pb-3 sm:px-6 lg:flex">
            {nav.map((item) => {
              const on = active(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={on ? 'page' : undefined}
                  className={`rounded-btn px-3 py-1.5 text-sm font-semibold whitespace-nowrap ${
                    on ? 'bg-gold text-teal-ink' : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      {!isLeader && (
        <nav aria-label="Portal mobile" className="shrink-0 border-b border-teal/10 bg-white lg:hidden">
          <div className="flex gap-1 overflow-x-auto px-3 py-2">
            {nav.map((item) => {
              const on = active(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-btn px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    on ? 'bg-teal text-white' : 'text-teal hover:bg-mist'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <main className={`flex-1 overflow-y-auto ${isLeader ? 'pb-20' : ''}`}>
        <AskRoom>
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
        </AskRoom>
      </main>

      {isLeader && (
        <nav
          aria-label="Chapter tabs"
          className="fixed inset-x-0 bottom-0 z-[90] border-t border-teal/10 bg-white/95 backdrop-blur"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 gap-1 px-2 py-2">
            {LEADER_TABS.map((item) => {
              const on = active(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={on ? 'page' : undefined}
                  className={`rounded-xl px-1 py-2 text-center text-[11px] font-semibold leading-tight ${
                    on ? 'bg-teal text-white' : 'text-teal-soft hover:bg-mist'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
      {!isLeader && <AskPanel />}
    </div>
  );
  // The agent API is staff only, so chapter leaders do not get the panel.
  return isLeader ? shell : <AskProvider>{shell}</AskProvider>;
}
