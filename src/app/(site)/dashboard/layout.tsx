import type { Metadata } from 'next';
import DashboardShell from '@/components/dashboard/DashboardShell';
import DashboardUnavailable from '@/components/dashboard/DashboardUnavailable';
import { getDashboardContext } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getDashboardContext();

  if (ctx.status !== 'ok') {
    return (
      <DashboardShell>
        <div className="mx-auto mt-10 max-w-lg">
          <DashboardUnavailable ctx={ctx} />
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role={ctx.role} name={ctx.name}>
      {children}
    </DashboardShell>
  );
}
