// Validators for the director's Agent admin page (/portal/admin/agent). Pure functions, so they are
// tested without a database. The database checks the same rules again (026_agent.sql).

export const AGENT_MODELS = ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-6', 'claude-haiku-5-5'] as const;
export const AGENT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export const POLICY_MODES = ['auto', 'approve', 'off'] as const;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function normalizeScope(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (s === '' || s === 'default') return 'default';
  const id = s.replace(/^channel:/i, '').toUpperCase();
  return /^[A-Z0-9]{6,20}$/.test(id) ? 'channel:' + id : null;
}

export interface ConfigPatch {
  runtime?: 'legacy' | 'managed';
  model?: string;
  effort?: string;
  agent_id?: string | null;
  environment_id?: string | null;
  monthly_budget_cents?: number;
  per_run_cents?: number;
  routine_profile_id?: string | null;
}

const dollarsToCents = (v: unknown): number | null => {
  const n = Number(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

export function parseConfigPatch(b: Record<string, unknown>): Result<ConfigPatch> {
  const p: ConfigPatch = {};
  if ('runtime' in b) {
    if (b.runtime !== 'legacy' && b.runtime !== 'managed') return { ok: false, error: 'Runtime must be legacy or managed' };
    p.runtime = b.runtime;
  }
  if ('model' in b) {
    if (!AGENT_MODELS.includes(b.model as (typeof AGENT_MODELS)[number])) return { ok: false, error: 'Unknown model' };
    p.model = b.model as string;
  }
  if ('effort' in b) {
    if (!AGENT_EFFORTS.includes(b.effort as (typeof AGENT_EFFORTS)[number])) return { ok: false, error: 'Unknown effort' };
    p.effort = b.effort as string;
  }
  for (const [key, prefix] of [['agent_id', 'agent_'], ['environment_id', 'env_']] as const) {
    if (!(key in b)) continue;
    const s = String(b[key] ?? '').trim();
    if (!s) p[key] = null;
    else if (!new RegExp('^' + prefix + '[A-Za-z0-9]{6,64}$').test(s)) return { ok: false, error: `${key === 'agent_id' ? 'Agent' : 'Environment'} ID should look like ${prefix}…` };
    else p[key] = s;
  }
  if ('routine_profile_id' in b) {
    const s = String(b.routine_profile_id ?? '').trim();
    if (s && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { ok: false, error: 'Pick a person for scheduled posts' };
    p.routine_profile_id = s || null;
  }
  if ('monthly_budget' in b) {
    const c = dollarsToCents(b.monthly_budget);
    if (c === null || c > 1_000_000) return { ok: false, error: 'Monthly budget must be between $0.01 and $10,000' };
    p.monthly_budget_cents = c;
  }
  if ('per_run' in b) {
    const c = dollarsToCents(b.per_run);
    if (c === null || c > 100_000) return { ok: false, error: 'Per-question cap must be between $0.01 and $1,000' };
    p.per_run_cents = c;
  }
  if (p.per_run_cents && p.monthly_budget_cents && p.per_run_cents > p.monthly_budget_cents) {
    return { ok: false, error: 'Per-question cap cannot be more than the monthly budget' };
  }
  if (p.runtime === 'managed' && ('agent_id' in p || 'environment_id' in p) && (!p.agent_id || !p.environment_id)) {
    return { ok: false, error: 'Managed needs both an agent ID and an environment ID' };
  }
  if (!Object.keys(p).length) return { ok: false, error: 'Nothing to change' };
  return { ok: true, value: p };
}

export function parsePolicyPatch(kind: string, b: Record<string, unknown>): Result<{ mode?: string; daily_limit?: number | null }> {
  const p: { mode?: string; daily_limit?: number | null } = {};
  if ('mode' in b) {
    if (!POLICY_MODES.includes(b.mode as (typeof POLICY_MODES)[number])) return { ok: false, error: 'Unknown mode' };
    if (kind === 'write' && b.mode === 'auto') return { ok: false, error: 'Changes always need approval' };
    p.mode = b.mode as string;
  }
  if ('daily_limit' in b) {
    const s = String(b.daily_limit ?? '').trim();
    if (!s) p.daily_limit = null;
    else {
      const n = Number(s);
      if (!Number.isInteger(n) || n < 1 || n > 10_000) return { ok: false, error: 'Daily limit must be a whole number from 1 to 10,000' };
      p.daily_limit = n;
    }
  }
  if (!Object.keys(p).length) return { ok: false, error: 'Nothing to change' };
  return { ok: true, value: p };
}

/** Slack member IDs look like U0123ABCD (or W… on Enterprise Grid). Empty unlinks. */
export function parseSlackId(v: unknown): Result<string | null> {
  const s = String(v ?? '').trim().toUpperCase();
  if (!s) return { ok: true, value: null };
  return /^[UW][A-Z0-9]{6,20}$/.test(s) ? { ok: true, value: s } : { ok: false, error: 'A Slack member ID looks like U0123ABCD' };
}

export function budgetLine(spentCents: number, capCents: number): { pct: number; mode: 'normal' | 'fallback' | 'stopped' } {
  const raw = capCents > 0 ? (spentCents / capCents) * 100 : 100;
  return { pct: Math.floor(raw * 10) / 10, mode: raw >= 100 ? 'stopped' : raw >= 80 ? 'fallback' : 'normal' };
}

export const usd = (cents: number) => '$' + (cents / 100).toFixed(2);
