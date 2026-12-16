// Auth shell for the SSA leader dashboard (/ssa, /ssa/help, /ssa/events, ...).
// This is a route group, so "(portal)" is not part of the URL. Static segments
// (help, events, content, ai) win over the public /ssa/[slug] landing pages.
import type { Metadata } from 'next';
import { getLeader } from '@/lib/ssa-auth';
import AccessNotice from '@/components/ssa/AccessNotice';
import PortalNav from '@/components/ssa/PortalNav';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'SSA Leader Dashboard', robots: { index: false, follow: false } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const leader = await getLeader();
  if (leader.status !== 'ok') {
    return <div className="min-h-[60vh] bg-sand"><AccessNotice state={leader} /></div>;
  }
  return (
    <div className="min-h-[70vh] bg-sand">
      <div className="border-b border-teal/10 bg-white">
        <div className="mx-auto max-w-wrap px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-display text-[11px] uppercase tracking-widest text-gold-deep">Leader dashboard</p>
              <p className="font-display text-lg font-bold text-teal">{leader.ssa.name}</p>
            </div>
            <p className="text-xs text-teal-soft">{leader.email}</p>
          </div>
          <div className="mt-3"><PortalNav slug={leader.ssa.slug} /></div>
        </div>
      </div>
      <div className="mx-auto max-w-wrap px-5 py-10">{children}</div>
    </div>
  );
}
