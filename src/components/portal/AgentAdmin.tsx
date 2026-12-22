'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AGENT_EFFORTS, AGENT_MODELS } from '@/lib/agent-admin';

const input = 'rounded-lg border border-teal/20 bg-white px-2 py-1 text-xs';

function useSave() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (url: string, method: string, body?: Record<string, unknown>) => {
    setBusy(true);
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? 'Saved' : data.error || 'Could not save');
    if (res.ok) router.refresh();
    return res.ok;
  };
  return { msg, busy, save };
}

export type ConfigRow = {
  scope: string; runtime: string; model: string; effort: string;
  agent_id: string | null; environment_id: string | null; monthly_budget_cents: number; per_run_cents: number;
  routine_profile_id?: string | null;
};

export function AgentConfigForm({ row, people = [] }: { row: ConfigRow; people?: { id: string; name: string }[] }) {
  const { msg, busy, save } = useSave();
  const isDefault = row.scope === 'default';
  return (
    <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      save('/api/portal/agent/config', 'PATCH', { scope: row.scope, ...Object.fromEntries(fd.entries()) });
    }}>
      <label className="text-xs text-teal-soft">Runtime
        <select name="runtime" defaultValue={row.runtime} className={`${input} mt-1 block w-full`}>
          <option value="legacy">Legacy bot (current)</option>
          <option value="managed">Managed agent</option>
        </select>
      </label>
      <label className="text-xs text-teal-soft">Model
        <select name="model" defaultValue={row.model} className={`${input} mt-1 block w-full`}>
          {AGENT_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="text-xs text-teal-soft">Effort
        <select name="effort" defaultValue={row.effort} className={`${input} mt-1 block w-full`}>
          {AGENT_EFFORTS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="text-xs text-teal-soft">Monthly budget ($)
        <input name="monthly_budget" defaultValue={(row.monthly_budget_cents / 100).toFixed(2)} inputMode="decimal" className={`${input} mt-1 block w-full`} />
      </label>
      <label className="text-xs text-teal-soft">Per-question cap ($)
        <input name="per_run" defaultValue={(row.per_run_cents / 100).toFixed(2)} inputMode="decimal" className={`${input} mt-1 block w-full`} />
      </label>
      <label className="text-xs text-teal-soft">Agent ID
        <input name="agent_id" defaultValue={row.agent_id ?? ''} placeholder="agent_…" className={`${input} mt-1 block w-full font-mono`} />
      </label>
      <label className="text-xs text-teal-soft">Environment ID
        <input name="environment_id" defaultValue={row.environment_id ?? ''} placeholder="env_…" className={`${input} mt-1 block w-full font-mono`} />
      </label>
      {people.length > 0 && (
        <label className="text-xs text-teal-soft">Scheduled posts run as
          <select name="routine_profile_id" defaultValue={row.routine_profile_id ?? ''} className={`${input} mt-1 block w-full`}>
            <option value="">Nobody (scheduled posts use the template)</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <div className="flex items-end gap-2">
        <button disabled={busy} className="rounded-btn bg-teal px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Save</button>
        {!isDefault && (
          <button type="button" disabled={busy} onClick={() => save(`/api/portal/agent/config?scope=${encodeURIComponent(row.scope)}`, 'DELETE')}
            className="rounded-btn bg-mist px-3 py-1.5 text-xs font-semibold text-teal">Remove override</button>
        )}
        {msg && <span className={`text-xs ${msg === 'Saved' ? 'text-emerald-700' : 'text-red-700'}`}>{msg}</span>}
      </div>
    </form>
  );
}

export function AddChannelOverride() {
  const { msg, busy, save } = useSave();
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      save('/api/portal/agent/config', 'PATCH', { scope: fd.get('channel'), runtime: 'legacy' });
    }}>
      <input name="channel" placeholder="Slack channel ID (C0123ABCD)" aria-label="Slack channel ID" className={`${input} w-56 font-mono`} />
      <button disabled={busy} className="rounded-lg bg-mist px-2 py-1 text-xs font-semibold text-teal">Add channel setting</button>
      {msg && msg !== 'Saved' && <span className="text-xs text-red-700">{msg}</span>}
    </form>
  );
}

export function PolicyControls({ tool, kind, mode, dailyLimit }: { tool: string; kind: string; mode: string; dailyLimit: number | null }) {
  const { msg, busy, save } = useSave();
  const modes = kind === 'write' ? [['approve', 'Needs approval'], ['off', 'Off']] : [['auto', 'On'], ['off', 'Off']];
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      save(`/api/portal/agent/policies/${tool}`, 'PATCH', { mode: fd.get('mode'), daily_limit: fd.get('daily_limit') });
    }}>
      <select name="mode" defaultValue={mode} aria-label={`${tool} mode`} className={input}>
        {modes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input name="daily_limit" defaultValue={dailyLimit ?? ''} placeholder="no limit" inputMode="numeric" aria-label={`${tool} daily limit`} className={`${input} w-20`} />
      <button disabled={busy} className="rounded-lg bg-mist px-2 py-1 text-xs font-semibold text-teal">Save</button>
      {msg && msg !== 'Saved' && <span className="text-xs text-red-700">{msg}</span>}
    </form>
  );
}

export function SlackLink({ profileId, slackId }: { profileId: string; slackId: string | null }) {
  const { msg, busy, save } = useSave();
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      save('/api/portal/agent/slack-map', 'POST', { profile_id: profileId, slack_user_id: fd.get('slack') });
    }}>
      <input name="slack" defaultValue={slackId ?? ''} placeholder="U0123ABCD" aria-label="Slack member ID" className={`${input} w-32 font-mono`} />
      <button disabled={busy} className="rounded-lg bg-mist px-2 py-1 text-xs font-semibold text-teal">{slackId ? 'Update' : 'Link'}</button>
      {msg && <span className={`text-xs ${msg === 'Saved' ? 'text-emerald-700' : 'text-red-700'}`}>{msg}</span>}
    </form>
  );
}
