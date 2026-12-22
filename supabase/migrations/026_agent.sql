-- 026: agent runtime (built, flagged off).
--
-- The Managed Agents runtime runs only where agent_configs.runtime = 'managed'. The default row
-- is 'legacy', so the existing Slack bot keeps answering exactly as before.
--
--   agent_configs     per-scope switch, model, skills, monthly budget (cents) and thresholds
--   agent_policies    per-tool mode (auto | approve | off), which roles may use it, daily limit
--   agent_sessions    Slack thread <-> Managed Agents session (+ the vault that holds its run token)
--   agent_runs        one row per question: who, which path, tools, approvals, tokens, cost, outcome
--   agent_tool_calls  every tool call the usm-mcp server made, allowed or refused
--
-- usm-mcp calls exactly one function, agent_tool(actor, run, tool, args). It checks the policy,
-- then runs the tool AS the asking person (request.jwt.claim.sub), so every read uses the same
-- visibility rules as the portal and every write goes through request_approval(): the agent can
-- propose changes, never make them.

-- ── 1. Config ───────────────────────────────────────────────────────────────
create table if not exists public.agent_configs (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  scope                text not null default 'default'
                       check (scope = 'default' or scope ~ '^channel:[A-Z0-9]{6,20}$'),
  runtime              text not null default 'legacy' check (runtime in ('legacy', 'managed')),
  model                text not null default 'claude-opus-5-6' check (model ~ '^claude-[a-z0-9-]{3,40}$'),
  effort               text not null default 'medium' check (effort in ('low', 'medium', 'high', 'xhigh', 'max')),
  skills               text[] not null default '{}',
  agent_id             text check (agent_id is null or agent_id ~ '^agent_[A-Za-z0-9]{6,64}$'),
  environment_id       text check (environment_id is null or environment_id ~ '^env_[A-Za-z0-9]{6,64}$'),
  monthly_budget_cents int not null default 5000 check (monthly_budget_cents between 1 and 1000000),
  per_run_cents        int not null default 100 check (per_run_cents between 1 and 100000),
  fallback_pct         int not null default 80,
  stop_pct             int not null default 100,
  notes                text,
  updated_by           uuid references public.profiles(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, scope),
  check (fallback_pct between 1 and 100 and stop_pct between fallback_pct and 200)
);
drop trigger if exists agent_configs_updated_at on public.agent_configs;
create trigger agent_configs_updated_at before update on public.agent_configs for each row execute function public.set_updated_at();

insert into public.agent_configs (scope, runtime, skills)
values ('default', 'legacy',
        array['usm-voice', 'zero-invention', 'sikhi-gate', 'draft-zero', 'loi-writing', 'grant-discovery',
              'metric-authoring', 'dashboard-authoring', 'onboarding-guide'])
on conflict (org_id, scope) do nothing;

-- Slack user -> portal profile. The agent only ever acts for a mapped person; anyone else gets the
-- legacy bot. Only a director (or the service role) can set or change the mapping.
alter table public.profiles add column if not exists slack_user_id text;
do $$ begin
  alter table public.profiles add constraint profiles_slack_user_id_check check (slack_user_id is null or slack_user_id ~ '^[UW][A-Z0-9]{6,20}$');
exception when duplicate_object then null; end $$;
create unique index if not exists profiles_slack_user_uidx on public.profiles (slack_user_id) where slack_user_id is not null;

create or replace function public.guard_profile_slack_id() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.slack_user_id is distinct from old.slack_user_id
     and auth.uid() is not null and not public.is_director() then
    raise exception 'only a director can link a Slack account' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_slack_id on public.profiles;
create trigger profiles_guard_slack_id before update of slack_user_id on public.profiles
  for each row execute function public.guard_profile_slack_id();

create or replace function public.agent_profile_for_slack(p_slack text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'role', p.role, 'ssa_id', p.ssa_id, 'name', p.full_name)
    from public.profiles p
   where p.slack_user_id = p_slack and p.role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader');
$$;
revoke execute on function public.agent_profile_for_slack(text) from public, anon, authenticated;
grant execute on function public.agent_profile_for_slack(text) to service_role;

-- ── 2. Tool policies ────────────────────────────────────────────────────────
-- kind: read = answers from USM data; external = knowledge/Drive tools run by usm-mcp itself after
-- this check; write = proposals, always an approval row. A write tool can never be 'auto'.
create table if not exists public.agent_policies (
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  tool        text not null check (tool ~ '^[a-z_]{3,40}$'),
  kind        text not null check (kind in ('read', 'external', 'write')),
  mode        text not null default 'auto' check (mode in ('auto', 'approve', 'off')),
  roles       text[] not null default array['director', 'usm_admin', 'sevadaar'],
  daily_limit int check (daily_limit is null or daily_limit between 1 and 10000),
  conditions  jsonb not null default '{}'::jsonb,
  description text,
  updated_at  timestamptz not null default now(),
  primary key (org_id, tool),
  check (kind <> 'write' or mode <> 'auto')
);
drop trigger if exists agent_policies_updated_at on public.agent_policies;
create trigger agent_policies_updated_at before update on public.agent_policies for each row execute function public.set_updated_at();

insert into public.agent_policies (tool, kind, mode, roles, daily_limit, description) values
  ('search_brain',          'external', 'auto',    array['director', 'usm_admin', 'sevadaar'], null, 'Search the Second Brain (vetted docs first).'),
  ('search_drive',          'external', 'auto',    array['director', 'usm_admin', 'sevadaar'], 200,  'Search USM Google Drive.'),
  ('list_drive_folder',     'external', 'auto',    array['director', 'usm_admin', 'sevadaar'], 200,  'List a Drive folder.'),
  ('read_sheet',            'external', 'auto',    array['director', 'usm_admin', 'sevadaar'], 200,  'Read a Google Sheet.'),
  ('read_drive_doc',        'external', 'auto',    array['director', 'usm_admin', 'sevadaar'], 200,  'Read a Google Doc.'),
  ('where_is',              'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'Where a kind of information lives.'),
  ('list_metrics',          'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'Metrics the asker may see.'),
  ('get_metric',            'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'One metric with as-of time and source.'),
  ('find_records',          'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'Find people, orgs, grants, projects, tasks.'),
  ('get_record',            'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'One record with links and recent activity.'),
  ('my_work',               'read',     'auto',    array['director', 'usm_admin', 'sevadaar', 'ssa_leader'], null, 'Open tasks and approvals for the asker.'),
  ('propose_record_change', 'write',    'approve', array['director', 'usm_admin', 'sevadaar'], 50, 'Propose a change to a person or organization.'),
  ('propose_grant_stage',   'write',    'approve', array['director', 'usm_admin', 'sevadaar'], 50, 'Propose moving a grant to another stage.'),
  ('propose_dashboard',     'write',    'approve', array['director', 'usm_admin', 'sevadaar'], 20, 'Draft a dashboard and ask for approval.'),
  ('propose_email_draft',   'write',    'approve', array['director', 'usm_admin', 'sevadaar'], 30, 'Draft an email for a director to approve. Never sends.')
on conflict (org_id, tool) do nothing;

-- ── 3. Sessions, runs, tool calls ───────────────────────────────────────────
create table if not exists public.agent_sessions (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  channel              text,
  thread_ts            text,
  profile_id           uuid references public.profiles(id) on delete set null,
  anthropic_session_id text unique,
  vault_id             text,
  credential_id        text,
  list_cost_cents      numeric(12, 2) not null default 0,
  created_at           timestamptz not null default now(),
  last_used_at         timestamptz not null default now()
);
create unique index if not exists agent_sessions_thread_uidx on public.agent_sessions (org_id, channel, thread_ts)
  where channel is not null and thread_ts is not null;

create table if not exists public.agent_runs (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  session_id     uuid references public.agent_sessions(id) on delete set null,
  trigger        text not null default 'slack' check (trigger in ('slack', 'portal', 'routine', 'spike')),
  runtime        text not null check (runtime in ('managed', 'legacy')),
  profile_id     uuid references public.profiles(id) on delete set null,
  slack_user     text,
  channel        text,
  thread_ts      text,
  model          text,
  status         text not null default 'running'
                 check (status in ('running', 'done', 'error', 'fallback', 'stopped', 'timeout')),
  question       text check (char_length(question) <= 4000),   -- already PII-redacted
  answer_preview text check (char_length(answer_preview) <= 1000),
  tool_count     int not null default 0,
  approval_ids   uuid[] not null default '{}',
  sources        jsonb not null default '[]'::jsonb,
  input_tokens   int,
  output_tokens  int,
  cost_cents     numeric(12, 2) not null default 0 check (cost_cents >= 0),
  latency_ms     int,
  error          text,
  created_at     timestamptz not null default now(),
  finished_at    timestamptz
);
create index if not exists agent_runs_month_idx on public.agent_runs (org_id, created_at desc);

create table if not exists public.agent_tool_calls (
  id          bigint generated always as identity primary key,
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  run_id      uuid references public.agent_runs(id) on delete cascade,
  profile_id  uuid references public.profiles(id) on delete set null,
  tool        text not null,
  kind        text,
  ok          boolean not null,
  error       text,
  approval_id uuid references public.approvals(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists agent_tool_calls_daily_idx on public.agent_tool_calls (profile_id, tool, created_at desc);
create index if not exists agent_tool_calls_run_idx on public.agent_tool_calls (run_id);

-- ── 4. RLS ──────────────────────────────────────────────────────────────────
alter table public.agent_configs enable row level security;
alter table public.agent_policies enable row level security;
alter table public.agent_sessions enable row level security;
alter table public.agent_runs enable row level security;
alter table public.agent_tool_calls enable row level security;

drop policy if exists agent_configs_director_all on public.agent_configs;
create policy agent_configs_director_all on public.agent_configs for all using (public.is_director()) with check (public.is_director());
drop policy if exists agent_configs_staff_read on public.agent_configs;
create policy agent_configs_staff_read on public.agent_configs for select using (public.is_staff());

drop policy if exists agent_policies_director_all on public.agent_policies;
create policy agent_policies_director_all on public.agent_policies for all using (public.is_director()) with check (public.is_director());
drop policy if exists agent_policies_staff_read on public.agent_policies;
create policy agent_policies_staff_read on public.agent_policies for select using (public.is_staff());

drop policy if exists agent_sessions_director_read on public.agent_sessions;
create policy agent_sessions_director_read on public.agent_sessions for select using (public.is_director());

drop policy if exists agent_runs_read on public.agent_runs;
create policy agent_runs_read on public.agent_runs for select using (public.is_director() or profile_id = auth.uid());

drop policy if exists agent_tool_calls_director_read on public.agent_tool_calls;
create policy agent_tool_calls_director_read on public.agent_tool_calls for select using (public.is_director());

-- No client writes to sessions, runs or tool calls: the Edge Functions use the service role.
revoke insert, update, delete on public.agent_sessions, public.agent_runs, public.agent_tool_calls from anon, authenticated;

-- ── 5. Budget ───────────────────────────────────────────────────────────────
-- Which config applies: the channel's own row if there is one, else the default.
create or replace function public.agent_config_for(p_scope text)
returns public.agent_configs
language sql stable security definer set search_path = public as $$
  select c from public.agent_configs c
   where c.org_id = '00000000-0000-4000-8000-000000000001' and c.scope in (coalesce(p_scope, 'default'), 'default')
   order by (c.scope = 'default') asc
   limit 1;
$$;

-- mode: normal (managed runs allowed) | fallback (>= fallback_pct: legacy single-shot path)
--       | stopped (>= stop_pct: no new runs). Spend = this calendar month's agent_runs.
create or replace function public.agent_budget_state(p_scope text default 'default')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c public.agent_configs := public.agent_config_for(p_scope);
  v_spent numeric;
  v_pct numeric;
begin
  if c.id is null then return jsonb_build_object('runtime', 'legacy', 'mode', 'normal'); end if;
  select coalesce(sum(cost_cents), 0) into v_spent from public.agent_runs
   where org_id = c.org_id and created_at >= date_trunc('month', now());
  v_pct := round(100 * v_spent / c.monthly_budget_cents, 1);
  return jsonb_build_object(
    'scope', c.scope, 'runtime', c.runtime, 'model', c.model, 'effort', c.effort,
    'agent_id', c.agent_id, 'environment_id', c.environment_id,
    'spent_cents', v_spent, 'cap_cents', c.monthly_budget_cents, 'per_run_cents', c.per_run_cents,
    'pct', v_pct,
    'mode', case when v_pct >= c.stop_pct then 'stopped' when v_pct >= c.fallback_pct then 'fallback' else 'normal' end);
end;
$$;
revoke execute on function public.agent_config_for(text) from public, anon, authenticated;
revoke execute on function public.agent_budget_state(text) from public, anon;
grant execute on function public.agent_budget_state(text) to authenticated;   -- harmless numbers; portal admin page

-- ── 6. Tool bodies (run as the asker; called only through agent_tool) ───────
create or replace function public.agent_tool_exec(p_tool text, p_args jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_role text := public.my_role();
  v_ssa uuid := public.my_ssa();
  v_director boolean := public.is_director();
  v_staff boolean := public.is_staff();
  v_q text := nullif(trim(coalesce(p_args ->> 'query', '')), '');
  v_type text := p_args ->> 'type';
  v_id uuid;
  v_limit int := least(greatest(coalesce((p_args ->> 'limit')::int, 10), 1), 25);
  v_res jsonb;
  v_appr uuid;
  v_dash uuid;
  v_text text;
  v_sikhi boolean;
begin
  if p_tool = 'where_is' then
    if v_q is null then raise exception 'query is required' using errcode = '22023'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('topic', s.topic, 'description', s.description, 'system', s.system, 'location', s.location)), '[]')
      into v_res
      from (select * from public.source_registry s
             where (v_director or (v_staff and s.audience in ('staff', 'chapter')) or (v_ssa is not null and s.audience = 'chapter'))
               and (s.topic ilike '%' || v_q || '%' or s.description ilike '%' || v_q || '%')
             order by s.topic limit v_limit) s;
    return jsonb_build_object('results', v_res);

  elsif p_tool = 'list_metrics' then
    select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'label', d.label, 'unit', d.unit, 'description', d.description,
                                                 'status', d.status) order by d.key), '[]')
      into v_res
      from public.metric_definitions d
     where v_staff or (v_ssa is not null and d.status = 'approved' and d.audience in ('ssa', 'public'));
    return jsonb_build_object('metrics', v_res);

  elsif p_tool = 'get_metric' then
    select jsonb_build_object('key', d.key, 'label', d.label, 'unit', d.unit, 'description', d.description, 'status', d.status,
                              'freshness_hours', d.freshness_hours,
                              'snapshots', coalesce((
        select jsonb_agg(jsonb_build_object('period', s.period, 'dims', s.dims, 'value', s.value, 'as_of', s.computed_at,
                                            'stale', s.computed_at < now() - make_interval(hours => coalesce(d.freshness_hours, 24)),
                                            'source', s.source_ref) order by s.period, s.dims::text)
          from (select * from public.metric_snapshots s
                 where s.metric_key = d.key and s.org_id = d.org_id
                   and (p_args ->> 'period' is null or s.period = p_args ->> 'period')
                   and (v_staff or s.dims ->> 'ssa_id' = v_ssa::text)
                 order by s.computed_at desc limit 40) s), '[]'::jsonb))
      into v_res
      from public.metric_definitions d
     where d.key = p_args ->> 'key'
       and (v_staff or (v_ssa is not null and d.status = 'approved' and d.audience in ('ssa', 'public')));
    if v_res is null then raise exception 'unknown metric' using errcode = 'P0002'; end if;
    return v_res;

  elsif p_tool = 'find_records' then
    if v_type = 'person' then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'person', 'id', x.id, 'name', x.display_name, 'kind', x.kind, 'tags', x.tags,
                                                   'pipeline_stage', x.pipeline_stage, 'next_step', x.next_step, 'next_step_due', x.next_step_due)), '[]')
        into v_res
        from (select * from public.people p where public.can_see_record(p.sensitivity, p.owner_id)
                and (v_q is null or p.display_name ilike '%' || v_q || '%' or v_q = any(p.tags))
              order by p.display_name limit v_limit) x;
    elsif v_type = 'organization' then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'organization', 'id', x.id, 'name', x.name, 'kind', x.kind, 'website', x.website,
                                                   'tags', x.tags, 'pipeline_stage', x.pipeline_stage, 'next_step', x.next_step)), '[]')
        into v_res
        from (select * from public.organizations o where public.can_see_record(o.sensitivity, o.owner_id)
                and (v_q is null or o.name ilike '%' || v_q || '%' or v_q = any(o.tags))
              order by o.name limit v_limit) x;
    elsif v_type = 'grant' then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'grant', 'id', x.id, 'title', x.title, 'funder', x.funder, 'stage', x.stage,
                                                   'deadline', x.deadline, 'amount', x.amount, 'has_owner', x.owner_id is not null)), '[]')
        into v_res
        from (select * from public.grants g where (v_director or (public.is_sevadaar() and g.owner_id = me))
                and (v_q is null or g.title ilike '%' || v_q || '%' or g.funder ilike '%' || v_q || '%')
                and (p_args ->> 'stage' is null or g.stage = p_args ->> 'stage')
              order by g.deadline nulls last limit v_limit) x;
    elsif v_type in ('project', 'task') then
      if v_type = 'project' then
        select coalesce(jsonb_agg(jsonb_build_object('type', 'project', 'id', x.id, 'title', x.title, 'status', x.status,
                                                     'priority', x.priority, 'due_date', x.due_date)), '[]')
          into v_res
          from (select * from public.projects p where (v_staff or (v_role = 'ssa_leader' and p.ssa_id is not null and p.ssa_id = v_ssa))
                  and (v_q is null or p.title ilike '%' || v_q || '%')
                order by p.due_date nulls last limit v_limit) x;
      else
        select coalesce(jsonb_agg(jsonb_build_object('type', 'task', 'id', x.id, 'title', x.title, 'status', x.status,
                                                     'priority', x.priority, 'due_date', x.due_date, 'project_id', x.project_id)), '[]')
          into v_res
          from (select * from public.tasks t where (v_staff or (v_role = 'ssa_leader' and t.ssa_id is not null and t.ssa_id = v_ssa))
                  and (v_q is null or t.title ilike '%' || v_q || '%')
                  and (p_args ->> 'status' is null or t.status = p_args ->> 'status')
                order by t.due_date nulls last limit v_limit) x;
      end if;
    else
      raise exception 'type must be person, organization, grant, project or task' using errcode = '22023';
    end if;
    return jsonb_build_object('results', v_res);

  elsif p_tool = 'get_record' then
    v_id := (p_args ->> 'id')::uuid;
    if v_type = 'person' then
      select to_jsonb(x) - 'notes' - 'donor_id' - 'profile_id' into v_res from public.people x
       where x.id = v_id and public.can_see_record(x.sensitivity, x.owner_id);
    elsif v_type = 'organization' then
      select to_jsonb(x) - 'notes' - 'donor_id' into v_res from public.organizations x
       where x.id = v_id and public.can_see_record(x.sensitivity, x.owner_id);
    elsif v_type = 'grant' then
      select to_jsonb(x) - 'notes' into v_res from public.grants x
       where x.id = v_id and (v_director or (public.is_sevadaar() and x.owner_id = me));
    elsif v_type = 'project' then
      select to_jsonb(x) || jsonb_build_object('tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title,
                       'status', t.status, 'due_date', t.due_date) order by t.due_date nulls last) from public.tasks t where t.project_id = x.id), '[]'))
        into v_res from public.projects x
       where x.id = v_id and (v_staff or (v_role = 'ssa_leader' and x.ssa_id is not null and x.ssa_id = v_ssa));
    else
      raise exception 'type must be person, organization, grant or project' using errcode = '22023';
    end if;
    if v_res is null then raise exception 'record not found' using errcode = 'P0002'; end if;
    -- Links and recent history, only what the asker may see. Private contact fields are never returned.
    v_res := v_res || jsonb_build_object(
      'links', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'from_type', r.from_type, 'from_id', r.from_id,
                                                              'to_type', r.to_type, 'to_id', r.to_id))
                           from public.relationships r
                          where ((r.from_type = v_type and r.from_id = v_id and public.can_see_subject(r.to_type, r.to_id))
                              or (r.to_type = v_type and r.to_id = v_id and public.can_see_subject(r.from_type, r.from_id)))), '[]'),
      'activity', coalesce((select jsonb_agg(jsonb_build_object('verb', a.verb, 'summary', a.summary, 'at', a.created_at))
                              from (select * from public.activity a
                                     where a.subject_type = v_type and a.subject_id = v_id
                                       and (v_staff or (a.ssa_id is not null and a.ssa_id = v_ssa))
                                     order by a.created_at desc limit 10) a), '[]'));
    return v_res;

  elsif p_tool = 'my_work' then
    return jsonb_build_object(
      'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date,
                                                              'priority', t.priority) order by t.due_date nulls last)
                           from (select * from public.tasks t where t.owner_id = me and t.status <> 'done'
                                  order by t.due_date nulls last limit 25) t), '[]'),
      'approvals_waiting_on_me', case when v_director then coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'summary', a.payload ->> 'summary', 'requested_at', a.created_at))
            from (select * from public.approvals a where a.status = 'pending' order by a.created_at limit 15) a), '[]') else '[]'::jsonb end,
      'my_requests', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'status', a.status,
                                                                    'summary', a.payload ->> 'summary'))
                                 from (select * from public.approvals a where a.requested_by_profile = me
                                        order by a.created_at desc limit 10) a), '[]'));

  -- ── Writes: proposals only ──────────────────────────────────────────────
  elsif p_tool = 'propose_record_change' then
    v_appr := public.request_approval('record_change', jsonb_build_object(
      'type', v_type, 'id', p_args ->> 'id', 'patch', p_args -> 'patch', 'summary', p_args ->> 'summary', 'via', 'agent'));
  elsif p_tool = 'propose_grant_stage' then
    v_appr := public.request_approval('grant_stage', jsonb_build_object(
      'grant_id', p_args ->> 'grant_id', 'stage', p_args ->> 'stage', 'summary', p_args ->> 'summary', 'via', 'agent'));
  elsif p_tool = 'propose_dashboard' then
    if not v_staff then raise exception 'not allowed' using errcode = '42501'; end if;
    if jsonb_typeof(p_args -> 'spec') <> 'object' or jsonb_typeof(p_args -> 'spec' -> 'widgets') <> 'array'
       or jsonb_array_length(p_args -> 'spec' -> 'widgets') not between 1 and 24 then
      raise exception 'spec must have 1 to 24 widgets' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(p_args -> 'spec' -> 'widgets') w
                where not exists (select 1 from public.metric_definitions d where d.key = w ->> 'metric_key')) then
      raise exception 'every widget must name a known metric_key' using errcode = '22023';
    end if;
    insert into public.dashboards (slug, title, description, audience, spec, status, created_by, owner_id)
    values (p_args ->> 'slug', p_args ->> 'title', p_args ->> 'description', coalesce(p_args ->> 'audience', 'staff'),
            p_args -> 'spec', 'draft', 'agent', me)
    returning id into v_dash;
    v_appr := public.request_approval('dashboard', jsonb_build_object(
      'dashboard_id', v_dash, 'slug', p_args ->> 'slug', 'summary', coalesce(p_args ->> 'summary', 'Dashboard: ' || (p_args ->> 'title')),
      'via', 'agent'));
  elsif p_tool = 'propose_email_draft' then
    v_text := coalesce(p_args ->> 'subject', '') || ' ' || coalesce(p_args ->> 'body', '');
    -- Gurbani/Sikhi content always goes to a Sikhi reviewer first.
    v_sikhi := coalesce((p_args ->> 'sikhi_review')::boolean, false)
            or v_text ~* '\m(gurbani|shabad|hukamnama|gurmat|sikhi|ardas|japji|salok|bani|gurpurab|gurpurb)\M';
    v_appr := public.request_approval('email_draft', jsonb_build_object(
      'subject', p_args ->> 'subject', 'body', p_args ->> 'body', 'to', p_args -> 'to',
      'summary', coalesce(p_args ->> 'summary', 'Email draft: ' || left(p_args ->> 'subject', 80)), 'via', 'agent'), v_sikhi);
  else
    raise exception 'unknown tool %', p_tool using errcode = '22023';
  end if;

  return jsonb_build_object('approval_id', v_appr, 'dashboard_id', v_dash, 'status', 'pending',
                            'note', 'Proposed. Nothing changes until a director approves it in the portal Review queue.');
end;
$$;
revoke execute on function public.agent_tool_exec(text, jsonb) from public, anon, authenticated;

-- ── 7. The one entry point usm-mcp calls ────────────────────────────────────
create or replace function public.agent_tool(p_actor uuid, p_run uuid, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_pol public.agent_policies;
  v_used int;
  v_prev text := current_setting('request.jwt.claim.sub', true);
  v_res jsonb;
  v_err text;
  v_appr uuid;
begin
  select role into v_role from public.profiles where id = p_actor;
  select * into v_pol from public.agent_policies where org_id = '00000000-0000-4000-8000-000000000001' and tool = p_tool;

  if v_role is null then
    v_err := 'unknown user';
  elsif v_pol.tool is null then
    v_err := 'unknown tool';
  elsif v_pol.mode = 'off' or not (v_role = any(v_pol.roles)) then
    v_err := 'This tool is turned off for you by USM''s agent policy.';
  elsif v_pol.daily_limit is not null then
    select count(*) into v_used from public.agent_tool_calls
     where profile_id = p_actor and tool = p_tool and ok and created_at >= now() - interval '1 day';
    if v_used >= v_pol.daily_limit then v_err := 'Daily limit reached for ' || p_tool || '.'; end if;
  end if;

  if v_err is null and v_pol.kind = 'external' then
    v_res := jsonb_build_object('allowed', true);
  elsif v_err is null then
    perform set_config('request.jwt.claim.sub', p_actor::text, true);
    begin
      v_res := public.agent_tool_exec(p_tool, coalesce(p_args, '{}'::jsonb));
      v_appr := nullif(v_res ->> 'approval_id', '')::uuid;
    exception when others then
      v_err := sqlerrm;
    end;
    perform set_config('request.jwt.claim.sub', coalesce(v_prev, ''), true);
  end if;

  insert into public.agent_tool_calls (run_id, profile_id, tool, kind, ok, error, approval_id)
  values (case when exists (select 1 from public.agent_runs where id = p_run) then p_run end,
          case when v_role is null then null else p_actor end, left(p_tool, 60), v_pol.kind, v_err is null, left(v_err, 500), v_appr);
  if p_run is not null then
    update public.agent_runs
       set tool_count = tool_count + 1,
           approval_ids = case when v_appr is null then approval_ids else approval_ids || v_appr end
     where id = p_run;
  end if;

  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  return v_res;
end;
$$;
revoke execute on function public.agent_tool(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.agent_tool(uuid, uuid, text, jsonb) to service_role;
