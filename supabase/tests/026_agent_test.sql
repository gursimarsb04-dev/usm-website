-- 026: agent tool entry point (policy, scope, proposals only), budget state, RLS.
insert into public.grants (id, title, funder, stage) values
  ('a6000000-0000-4000-8000-000000000001', 'Agent test grant', 'Test Funder', 'research');
insert into public.people (id, display_name, kind, sensitivity, owner_id) values
  ('b6000000-0000-4000-8000-000000000001', 'Staff Visible', 'partner_contact', 'staff', null),
  ('b6000000-0000-4000-8000-000000000002', 'Director Only', 'donor', 'director', 'd0000000-0000-4000-8000-000000000001');
insert into public.person_private (person_id, email, phone)
values ('b6000000-0000-4000-8000-000000000001', 'private.person@example.com', '555-201-3344');
insert into public.tasks (id, title, status, ssa_id) values
  ('c6000000-0000-4000-8000-000000000001', 'Chapter one task', 'todo', '51000000-0000-4000-8000-000000000001'),
  ('c6000000-0000-4000-8000-000000000002', 'Chapter two task', 'todo', '52000000-0000-4000-8000-000000000001');
insert into public.agent_runs (id, runtime, profile_id, question)
values ('f6000000-0000-4000-8000-000000000001', 'managed', '50000000-0000-4000-8000-000000000001', 'test');

-- Defaults: legacy runtime, every write tool needs approval.
select pg_temp.ok((public.agent_budget_state('default') ->> 'runtime') = 'legacy', 'default runtime is legacy');
select pg_temp.ok(not exists (select 1 from public.agent_policies where kind = 'write' and mode = 'auto'), 'no write tool is auto');
do $$ begin
  update public.agent_policies set mode = 'auto' where tool = 'propose_grant_stage';
  raise exception 'write tool set to auto';
exception when check_violation then null; end $$;

-- Unknown users and tools, and roles the policy leaves out, are refused and logged.
select pg_temp.ok(public.agent_tool('a0000000-0000-4000-8000-000000000001', null, 'where_is', '{"query":"x"}') ? 'error', 'viewer refused');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'drop_tables', '{}') ->> 'error' = 'unknown tool', 'unknown tool refused');
select pg_temp.ok(public.agent_tool('c1000000-0000-4000-8000-000000000001', null, 'propose_grant_stage',
  '{"grant_id":"a6000000-0000-4000-8000-000000000001","stage":"selected"}') ? 'error', 'chapter leader cannot propose');
select pg_temp.ok((select count(*) from public.agent_tool_calls where not ok) = 3, 'refusals are logged');

-- Reads run as the asker.
select pg_temp.ok(jsonb_array_length(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'find_records',
  '{"type":"person","query":"Only"}') -> 'results') = 0, 'sevadaar does not see a director-only person');
select pg_temp.ok(jsonb_array_length(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'find_records',
  '{"type":"person","query":"Only"}') -> 'results') = 1, 'director sees it');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'get_record',
  '{"type":"person","id":"b6000000-0000-4000-8000-000000000002"}') ? 'error', 'sevadaar cannot open a director-only record');
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'get_record',
  '{"type":"person","id":"b6000000-0000-4000-8000-000000000001"}')::text not like '%private.person@%', 'private contact fields never returned');
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'get_record',
  '{"type":"person","id":"b6000000-0000-4000-8000-000000000001"}')::text not like '%555-201%', 'private phone never returned');
select pg_temp.ok((select jsonb_agg(r ->> 'title') from jsonb_array_elements(public.agent_tool('c1000000-0000-4000-8000-000000000001', null,
  'find_records', '{"type":"task","query":"Chapter"}') -> 'results') r) = '["Chapter one task"]'::jsonb, 'chapter leader sees only their chapter''s tasks');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'find_records',
  '{"type":"grant"}') -> 'results' = '[]'::jsonb, 'sevadaar sees only grants they own');
select pg_temp.ok(coalesce(current_setting('request.jwt.claim.sub', true), '') = '', 'caller identity restored after a tool call');

-- Writes become approvals and change nothing.
create temp table w on commit drop as
  select public.agent_tool('50000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'propose_grant_stage',
    '{"grant_id":"a6000000-0000-4000-8000-000000000001","stage":"selected","summary":"Ready to apply"}') as r;
select pg_temp.ok((select r ->> 'status' from w) = 'pending', 'proposal is pending');
select pg_temp.ok((select stage from public.grants where id = 'a6000000-0000-4000-8000-000000000001') = 'research', 'grant unchanged until approved');
select pg_temp.ok(exists (select 1 from public.approvals a, w where a.id = (w.r ->> 'approval_id')::uuid
  and a.kind = 'grant_stage' and a.status = 'pending' and a.payload ->> 'via' = 'agent'
  and a.requested_by_profile = '50000000-0000-4000-8000-000000000001'), 'approval requested as the asker, marked via agent');
select pg_temp.ok((select approval_ids from public.agent_runs where id = 'f6000000-0000-4000-8000-000000000001')
  = array[(select (r ->> 'approval_id')::uuid from w)], 'run records the approval');
select pg_temp.ok(exists (select 1 from public.agent_tool_calls c, w where c.approval_id = (w.r ->> 'approval_id')::uuid
  and c.run_id = 'f6000000-0000-4000-8000-000000000001' and c.ok), 'tool call logged with its approval');

-- A failing proposal leaves nothing behind.
create temp table n0 on commit drop as select count(*) as n from public.approvals;
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'propose_record_change',
  '{"type":"person","id":"b6000000-0000-4000-8000-000000000001","patch":{"sensitivity":"director"}}') ? 'error', 'unlisted field refused');
select pg_temp.ok((select count(*) from public.approvals) = (select n from n0), 'no approval row from a refused proposal');

-- Every agent write is an approval: no tool call ever produced a write without one.
select pg_temp.ok(not exists (select 1 from public.agent_tool_calls where kind = 'write' and ok and approval_id is null),
  'no successful write without an approval');

-- Sikhi gate on email drafts.
create temp table em on commit drop as
  select public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_email_draft',
           '{"subject":"Gurpurab invite","body":"Join us for kirtan and a shabad reflection."}') as sikhi,
         public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_email_draft',
           '{"subject":"Volunteer shifts","body":"Can you help set up chairs on Saturday?"}') as plain;
select pg_temp.ok((select a.reviewer_role from public.approvals a, em where a.id = (em.sikhi ->> 'approval_id')::uuid) = 'sikhi',
  'Sikhi content goes to a Sikhi reviewer');
select pg_temp.ok((select a.reviewer_role from public.approvals a, em where a.id = (em.plain ->> 'approval_id')::uuid) = 'director',
  'other email drafts go to a director');

-- Agent-drafted dashboards start as pending drafts owned by the asker.
create temp table d on commit drop as
  select public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_dashboard',
    '{"slug":"agent-gaps","title":"Gaps","audience":"staff","spec":{"widgets":[{"type":"gap_list","metric_key":"gap_grants_no_owner","title":"Grants without an owner"}]}}') as r;
select pg_temp.ok(exists (select 1 from public.dashboards x, d where x.id = (d.r ->> 'dashboard_id')::uuid
  and x.status = 'pending' and x.created_by = 'agent' and x.owner_id = '50000000-0000-4000-8000-000000000001'), 'agent dashboard is pending');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_dashboard',
  '{"slug":"agent-bad","title":"Bad","spec":{"widgets":[{"type":"stat","metric_key":"made_up_metric"}]}}') ? 'error', 'unknown metric refused');

-- Daily limits and switching a tool off.
update public.agent_policies set daily_limit = 1 where tool = 'where_is';
select pg_temp.ok(not (public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'where_is', '{"query":"grants"}') ? 'error'), 'first call allowed');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'where_is', '{"query":"grants"}') ? 'error', 'limit enforced');
update public.agent_policies set mode = 'off' where tool = 'list_metrics';
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'list_metrics', '{}') ? 'error', 'off means off, even for a director');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'search_brain', '{}') ->> 'allowed' = 'true', 'external tools get a go-ahead');

-- Budget thresholds (default $50 cap: 80% falls back, 100% stops); a channel row overrides the default.
update public.agent_configs set runtime = 'managed' where scope = 'default';
select pg_temp.ok(public.agent_budget_state('channel:C0TEST01') ->> 'mode' = 'normal', 'normal under the threshold');
update public.agent_runs set cost_cents = 4000 where id = 'f6000000-0000-4000-8000-000000000001';
select pg_temp.ok(public.agent_budget_state('channel:C0TEST01') ->> 'mode' = 'fallback', 'fallback at 80%');
update public.agent_runs set cost_cents = 5000 where id = 'f6000000-0000-4000-8000-000000000001';
select pg_temp.ok(public.agent_budget_state('channel:C0TEST01') ->> 'mode' = 'stopped', 'stopped at 100%');
insert into public.agent_configs (scope, runtime, monthly_budget_cents) values ('channel:C0TEST01', 'legacy', 20000);
select pg_temp.ok(public.agent_budget_state('channel:C0TEST01') ->> 'runtime' = 'legacy'
  and public.agent_budget_state('channel:C0TEST01') ->> 'mode' = 'normal', 'channel config wins');

-- Slack mapping: only directors link accounts; unmapped or viewer accounts get nothing.
update public.profiles set slack_user_id = 'U0SEVA001' where id = '50000000-0000-4000-8000-000000000001';
update public.profiles set slack_user_id = 'U0VIEW001' where id = 'a0000000-0000-4000-8000-000000000001';
select pg_temp.ok(public.agent_profile_for_slack('U0SEVA001') ->> 'role' = 'sevadaar', 'mapped Slack user resolves');
select pg_temp.ok(public.agent_profile_for_slack('U0VIEW001') is null, 'viewer gets no agent');
select pg_temp.ok(public.agent_profile_for_slack('U0NOBODY1') is null, 'unmapped Slack user gets no agent');
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin
  update public.profiles set slack_user_id = 'U0HIJACK1' where id = '50000000-0000-4000-8000-000000000001';
  raise exception 'sevadaar relinked a Slack account';
exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

-- Clients cannot read the logs or write runs.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.agent_tool_calls) = 0, 'sevadaar cannot read tool-call logs');
select pg_temp.ok((select count(*) from public.agent_runs) = 1, 'sevadaar sees only their own runs');
do $$ begin
  insert into public.agent_runs (runtime) values ('managed');
  raise exception 'client inserted a run';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'my_work', '{}');
  raise exception 'client called agent_tool directly';
exception when insufficient_privilege then null; end $$;
reset role;
