// Native form sign-ups (migration 016): "Join the network" and program
// sign-ups. Directors only; RLS enforces the same rule in the database.
import EmptyState from '@/components/EmptyState';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import SignupStatus from '@/components/portal/SignupStatus';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';
import { fmtDate } from '@/lib/dashboard';
import { programFallbacks } from '@/lib/program-fallbacks';

export const dynamic = 'force-dynamic';

const ROLE_LABEL: Record<string, string> = {
  board: 'SSA board',
  member: 'SSA member',
  starting: 'Starting an SSA',
  other: 'Other',
};
const programTitle = (slug: string) => programFallbacks.find((p) => p.slug === slug)?.title ?? slug;

export default async function SignupsPage({ searchParams }: { searchParams: { show?: string } }) {
  const ctx = await okPortal(['director']);
  if (!ctx) {
    return <EmptyState title="Directors only" body="Sign-ups are visible to directors." actionLabel="Portal home" actionHref="/portal" />;
  }
  const showArchived = searchParams.show === 'all';

  let net = portalDb().from('network_signups').select('*').order('created_at', { ascending: false }).limit(200);
  let prog = portalDb().from('program_interest').select('*').order('created_at', { ascending: false }).limit(200);
  if (!showArchived) {
    net = net.neq('status', 'archived');
    prog = prog.neq('status', 'archived');
  }
  const [network, programs] = await Promise.all([safeQuery(net), safeQuery(prog)]);

  const th = 'px-3 py-2 text-left font-display text-xs font-semibold text-muted';
  const td = 'px-3 py-3 align-top text-sm text-ink';

  return (
    <>
      <PageHeader
        eyebrow="Director"
        title="Sign-ups"
        description="People who joined the network or signed up for a program on the website. Mark them contacted once someone has reached out."
        actions={
          <a href={showArchived ? '/portal/signups' : '/portal/signups?show=all'} className="text-sm font-semibold text-brand hover:text-brand-hover">
            {showArchived ? 'Hide archived' : 'Show archived'}
          </a>
        }
      />

      <div className="grid gap-6">
        <Panel title={`Join the network (${network.data.length})`}>
          {network.error && <p className="mb-3 text-sm text-amber-800">Could not load: {network.error}</p>}
          {!network.data.length ? (
            <EmptyState title="No network sign-ups yet" body="New sign-ups from /join-network appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[720px] border-collapse">
                <thead className="border-b border-rule">
                  <tr><th className={th}>Name</th><th className={th}>School / SSA</th><th className={th}>Role</th><th className={th}>Note</th><th className={th}>Date</th><th className={th}>Status</th></tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {network.data.map((r: any) => (
                    <tr key={r.id}>
                      <td className={td}>
                        <span className="font-semibold">{r.name}</span>
                        <a href={`mailto:${r.email}`} className="block text-brand hover:underline">{r.email}</a>
                      </td>
                      <td className={td}>{r.school}{r.ssa_name ? <span className="block text-muted">{r.ssa_name}</span> : null}</td>
                      <td className={td}>{ROLE_LABEL[r.role] ?? r.role}</td>
                      <td className={`${td} max-w-xs whitespace-pre-line text-muted`}>{r.message || '—'}</td>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(r.created_at)}</td>
                      <td className={td}><SignupStatus id={r.id} kind="network" status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title={`Program sign-ups (${programs.data.length})`}>
          {programs.error && <p className="mb-3 text-sm text-amber-800">Could not load: {programs.error}</p>}
          {!programs.data.length ? (
            <EmptyState title="No program sign-ups yet" body="LSAT Prep and Salok Mahala 9 sign-ups appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[720px] border-collapse">
                <thead className="border-b border-rule">
                  <tr><th className={th}>Program</th><th className={th}>Name</th><th className={th}>School</th><th className={th}>Note</th><th className={th}>Date</th><th className={th}>Status</th></tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {programs.data.map((r: any) => (
                    <tr key={r.id}>
                      <td className={`${td} font-semibold`}>{programTitle(r.program_slug)}</td>
                      <td className={td}>
                        {r.name}
                        <a href={`mailto:${r.email}`} className="block text-brand hover:underline">{r.email}</a>
                      </td>
                      <td className={td}>{r.school || '—'}</td>
                      <td className={`${td} max-w-xs whitespace-pre-line text-muted`}>{r.message || '—'}</td>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(r.created_at)}</td>
                      <td className={td}><SignupStatus id={r.id} kind="program" status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
