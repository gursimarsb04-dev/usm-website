import { assertEquals } from 'jsr:@std/assert@1';
import { budgetLine, normalizeScope, parseConfigPatch, parsePolicyPatch, parseSlackId } from '../../src/lib/agent-admin.ts';

Deno.test('scope: default, channel ids, junk', () => {
  assertEquals([normalizeScope(undefined), normalizeScope('default'), normalizeScope('c0123abcd'), normalizeScope('channel:C0123ABCD'), normalizeScope('#general')],
    ['default', 'default', 'channel:C0123ABCD', 'channel:C0123ABCD', null]);
});

Deno.test('config: dollars become cents, ids are checked, managed needs both ids', () => {
  assertEquals(parseConfigPatch({ monthly_budget: '$75.50', per_run: '2' }), { ok: true, value: { monthly_budget_cents: 7550, per_run_cents: 200 } });
  assertEquals(parseConfigPatch({ agent_id: '', environment_id: 'env_abc123' }), { ok: true, value: { agent_id: null, environment_id: 'env_abc123' } });
  assertEquals(parseConfigPatch({ agent_id: 'agt-1' }).ok, false);
  assertEquals(parseConfigPatch({ runtime: 'managed', agent_id: 'agent_abc123', environment_id: '' }).ok, false);
  assertEquals(parseConfigPatch({ runtime: 'sometimes' }).ok, false);
  assertEquals(parseConfigPatch({ model: 'gpt-5' }).ok, false);
  assertEquals(parseConfigPatch({ monthly_budget: '0' }).ok, false);
  assertEquals(parseConfigPatch({ monthly_budget: '5', per_run: '10' }).ok, false);
  assertEquals(parseConfigPatch({}).ok, false);
});

Deno.test('policies: a change can never run without approval', () => {
  assertEquals(parsePolicyPatch('write', { mode: 'auto' }), { ok: false, error: 'Changes always need approval' });
  assertEquals(parsePolicyPatch('write', { mode: 'off', daily_limit: '' }), { ok: true, value: { mode: 'off', daily_limit: null } });
  assertEquals(parsePolicyPatch('read', { mode: 'auto', daily_limit: '25' }), { ok: true, value: { mode: 'auto', daily_limit: 25 } });
  assertEquals(parsePolicyPatch('read', { daily_limit: '2.5' }).ok, false);
});

Deno.test('slack ids and budget line', () => {
  assertEquals(parseSlackId(' u0123abcd '), { ok: true, value: 'U0123ABCD' });
  assertEquals(parseSlackId(''), { ok: true, value: null });
  assertEquals(parseSlackId('someone@usm.org').ok, false);
  assertEquals([budgetLine(3999, 5000).mode, budgetLine(4000, 5000).mode, budgetLine(5000, 5000).mode, budgetLine(0, 0).mode], ['normal', 'fallback', 'stopped', 'stopped']);
});
