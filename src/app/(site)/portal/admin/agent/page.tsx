import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeader from '@/components/dashboard/PageHeader';
import Panel from '@/components/dashboard/Panel';
import StatCard from '@/components/dashboard/StatCard';
import { AddChannelOverride, AgentConfigForm, type ConfigRow, PolicyControls, SlackLink } from '@/components/portal/AgentAdmin';
import { budgetLine, usd } from '@/lib/agent-admin';
import { fmtDate } from '@/lib/dashboard';
import { okPortal, portalDb, safeQuery } from '@/lib/portal';

export const dynamic = 'force-dynamic';

type Policy = { tool: string; kind: string; mode: string; roles: string[]; daily_limit: number | null; description: string | null };
type Person = { id: string; full_name: string | null; role: string; slack_user_id: string | null };
type Run = { id: string; created_at: string; trigger: string; runtime: string; status: string; tool_count: number; approval_ids: string[]; cost_cents: number; latency_ms: number | null; question: string | null };

const KIND_LABEL: Record<string, string> = { read: 'USM data (read)', external: 'Second Brain and Drive (read)', write: 'Proposed changes' };
const MODE_HINT = { normal: 'Answering normally', fallback: 'Over 80%: new questions go to the legacy bot', stopped: 'Budget used up: no new agent answers' };

export default async function AgentAdminPage() {
  const ctx = await okPortal(['director']);
  if (!ctx) redirect('/portal');
  const db = portalDb();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const [configs, policies, people, runs, monthRuns] = await Promise.all([
    safeQuery<ConfigRow>(db.from('agent_configs').select('scope, runtime, model, effort, agent_id, environment_id, monthly_budget_cents, per_run_cents, routine_profile_id').order('scope')),
    safeQuery<Policy>(db.from('agent_policies').select('tool, kind, mode, roles, daily_limit, description').order('kind').order('tool')),
    safeQuery<Person>(db.from('profiles').select('id, full_name, role, slack_user_id').in('role', ['director', 'usm_admin', 'sevadaar', 'ssa_leader']).order('full_name')),
    safeQuery<Run>(db.from('agent_runs').select('id, created_at, trigger, runtime, status, tool_count, approval_ids, cost_cents, latency_ms, question').order('created_at', { ascending: false }).limit(25)),
    safeQuery<{ cost_cents: number }>(db.from('agent_runs').select('cost_cents').gte('created_at', monthStart)),
  ]);

  if (configs.error) {
    return (
      <>
        <Link href="/portal/admin" className="text-xs font-semibold text-teal-soft hover:text-brand">Admin</Link>
        <PageHeader eyebrow="Admin" title="Agent" description="The Managed Agents runtime for the Slack bot." />
        <p className="text-sm text-amber-800">Not set up yet (migration 026). {configs.error}</p>
      </>
    );
  }

  const def = configs.data.find((c) => c.scope === 'default');
  const spent = monthRuns.data.reduce((s, r) => s + Number(r.cost_cents), 0);
  const cap = def?.monthly_budget_cents ?? 0;
  const b = budgetLine(spent, cap);
  const linked = people.data.filter((p) => p.slack_user_id).length;
  const overrides = configs.data.filter((c) => c.scope !== 'default');
  const directors = people.data.filter((p) => p.role === 'director' || p.role === 'usm_admin').map((p) => ({ id: p.id, name: p.full_name || 'Unnamed' }));

  return (
    <>
      <Link href="/portal/admin" className="text-xs font-semibold text-teal-soft hover:text-brand">Admin</Link>
      <PageHeader
        eyebrow="Admin"
        title="Agent"
        description="Lets the Slack bot hand questions to a Claude agent that uses USM's own data with the asker's permissions. It can only propose changes; you approve them in Review. Off until the runtime is Managed here and AGENT_RUNTIME=managed is set on the Slack function."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Runtime (default)" value={def?.runtime === 'managed' ? 'Managed' : 'Legacy'} hint={def?.agent_id ? def.agent_id : 'No agent ID yet'} />
        <StatCard label="Spent this month" value={usd(spent)} hint={`of ${usd(cap)} (${b.pct}%)`} />
        <StatCard label="Budget state" value={b.mode === 'normal' ? 'Normal' : b.mode === 'fallback' ? 'Fallback' : 'Stopped'} hint={MODE_HINT[b.mode]} />
        <StatCard label="Slack people linked" value={`${linked} / ${people.data.length}`} hint="Unlinked people get the legacy bot" />
      </div>

      <div className="mt-6 grid gap-6">
        <Panel title="Settings">
          {def && <AgentConfigForm row={def} people={directors} />}
          <p className="mt-3 text-xs text-muted">
            Scheduled posts (AGENT_ROUTINES) use the chosen director&apos;s permissions and fall back to the usual template whenever the agent is off, unsure of a figure, or slow. The default model is Claude Opus 5.6, which needs 30-day data retention on the Anthropic organization. IDs come from <code>ant apply</code> (see <code>agent/README.md</code>).
          </p>
          {overrides.length > 0 && (
            <div className="mt-6 space-y-5">
              {overrides.map((o) => (
                <div key={o.scope} className="border-t border-teal/10 pt-4">
                  <p className="mb-2 font-mono text-xs font-semibold text-teal-ink">{o.scope}</p>
                  <AgentConfigForm row={o} people={directors} />
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 border-t border-teal/10 pt-4">
            <p className="mb-2 text-xs text-teal-soft">Try the agent in one channel first: add a setting for that channel and switch it to Managed.</p>
            <AddChannelOverride />
          </div>
        </Panel>

        <Panel title="Tools">
          {policies.error ? <p className="text-sm text-amber-800">{policies.error}</p> : (
            <ul className="divide-y divide-teal/10">
              {policies.data.map((p) => (
                <li key={p.tool} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-teal-ink">{p.tool}</p>
                    <p className="text-xs text-muted">{KIND_LABEL[p.kind] ?? p.kind} · {p.roles.join(', ')}{p.description ? ` · ${p.description}` : ''}</p>
                  </div>
                  <PolicyControls tool={p.tool} kind={p.kind} mode={p.mode} dailyLimit={p.daily_limit} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Slack accounts">
          <p className="mb-3 text-xs text-muted">In Slack: open the person&apos;s profile, then ⋯ → Copy member ID. The agent answers a person only once they are linked, and sees only what they can see in the portal.</p>
          <ul className="divide-y divide-teal/10">
            {people.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-teal-ink">{p.full_name || 'Unnamed'}</p>
                  <p className="text-xs text-muted">{p.role}</p>
                </div>
                <SlackLink profileId={p.id} slackId={p.slack_user_id} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Recent runs">
          {runs.data.length === 0 ? <p className="text-sm text-muted">No agent runs yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-teal-soft">
                  <tr><th className="py-2 pr-3">When</th><th className="pr-3">From</th><th className="pr-3">Status</th><th className="pr-3">Tools</th><th className="pr-3">Proposals</th><th className="pr-3">Cost</th><th className="pr-3">Time</th><th>Question</th></tr>
                </thead>
                <tbody className="divide-y divide-teal/10">
                  {runs.data.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.created_at)}</td>
                      <td className="pr-3">{r.trigger}</td>
                      <td className="pr-3">{r.status}</td>
                      <td className="pr-3">{r.tool_count}</td>
                      <td className="pr-3">{r.approval_ids?.length ?? 0}</td>
                      <td className="pr-3">{usd(Number(r.cost_cents))}</td>
                      <td className="pr-3">{r.latency_ms ? `${(r.latency_ms / 1000).toFixed(1)}s` : ''}</td>
                      <td className="max-w-xs truncate text-muted">{r.question}</td>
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
