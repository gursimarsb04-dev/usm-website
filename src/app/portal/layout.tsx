import type { Metadata } from 'next';
import { getPortalContext } from '@/lib/portal';
import PortalShell from '@/components/portal/PortalShell';
import PortalUnavailable from '@/components/portal/PortalUnavailable';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'USM Portal',
  robots: { index: false, follow: false },
};

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getPortalContext();
  if (ctx.status !== 'ok') {
    return (
      <div className="min-h-screen bg-sand">
        <PortalUnavailable state={ctx} />
      </div>
    );
  }
  return (
    <PortalShell role={ctx.role} name={ctx.name} chapterName={ctx.ssa?.name}>
      {children}
    </PortalShell>
  );
}
