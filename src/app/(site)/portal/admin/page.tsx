import { redirect } from 'next/navigation';
import Link from 'next/link';
import { isDirectorSession } from '@/lib/admin-session';
import { supabaseAdmin } from '@/lib/supabase-admin';

export default async function AdminDashboard() {
  if (!(await isDirectorSession())) redirect('/portal');

  const sb = supabaseAdmin();
  const [{ count: ssaCount }, { count: pendingCount }, { count: appCount }, { count: userCount }] = await Promise.all([
    sb.from('ssas').select('*', { count: 'exact', head: true }),
    sb.from('affiliation_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('ssa_applications').select('*', { count: 'exact', head: true }).eq('status', 'new'),
    sb.from('profiles').select('*', { count: 'exact', head: true }),
  ]);
  const { count: subCount } = await sb
    .from('newsletter_subscribers')
    .select('*', { count: 'exact', head: true });

  const cards = [
    { href: '/portal/admin/ssas', label: 'Manage SSAs', value: ssaCount ?? 0, sub: 'chapters' },
    { href: '/portal/admin/applications', label: 'SSA Applications', value: appCount ?? 0, sub: 'new' },
    { href: '/portal/admin/requests', label: 'Affiliation Requests', value: pendingCount ?? 0, sub: 'pending' },
    { href: '/portal/admin/subscribers', label: 'Subscribers', value: subCount ?? 0, sub: 'newsletter' },
    { href: '/portal/admin/ssas/new', label: 'Add New SSA', value: '+', sub: 'create chapter' },
    { href: '/portal/admin/handover', label: 'Handover', value: '⇄', sub: 'move work to a new person' },
    { href: '/portal/admin/alerts', label: 'Alerts', value: '!', sub: 'threshold messages to Slack' },
    { href: '/portal/admin/agent', label: 'Agent', value: '✦', sub: 'AI runtime, budget, tools' },
  ];

  return (
    <div className="mx-auto max-w-4xl px-5 py-14">
      <p className="text-xs uppercase tracking-widest text-brand font-semibold">USM Admin</p>
      <h1 className="font-display text-3xl font-bold text-teal mt-1">Admin Dashboard</h1>
      <p className="text-sm text-teal-soft mt-1">{userCount ?? 0} registered users across all chapters.</p>

      <div className="mt-10 grid gap-4 grid-cols-2 md:grid-cols-4">
        {cards.map(c => (
          <Link key={c.href} href={c.href}
            className="rounded-2xl bg-white border border-teal/10 p-6 hover:border-gold transition-colors">
            <p className="text-3xl font-display font-bold text-teal">{c.value}</p>
            <p className="text-xs text-teal-soft mt-0.5">{c.sub}</p>
            <p className="font-display font-semibold text-teal-ink mt-3">{c.label} →</p>
          </Link>
        ))}
      </div>

    </div>
  );
}
