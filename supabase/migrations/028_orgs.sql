-- ============================================================================
-- 028: organisations are isolated from each other; template packs.
--
--   1. profiles.org_id and current_org(): every signed-in person belongs to one org (default USM).
--   2. One RESTRICTIVE policy per table, ANDed with the existing ones:
--        tables with org_id      -> only rows of the reader's org
--        older USM-only tables   -> only readers in USM (they have no org_id yet)
--      and org_id defaults to the writer's org. For USM's own people nothing changes: every row
--      and every profile is USM's, so each new policy is true for them.
--   3. Edges that use the service role are scoped too: the agent only runs for USM profiles,
--      SQL metrics compute from USM-only tables so only USM may approve them, public_metrics
--      exposes org_id.
--   4. export_pack(org) / install_pack(org, pack) / create_org(slug, name): service role only.
--      Installs everything as draft or inactive; a director of the new org publishes.
--
-- Service-role edge functions bypass RLS: usm-metrics stamps each source's org, and the Slack
-- functions read USM's rows only (see their code). Safe to re-run.
-- ============================================================================

-- ── 1. Membership ──────────────────────────────────────────────────────────
alter table public.profiles add column if not exists org_id uuid not null
  default '00000000-0000-4000-8000-000000000001' references public.orgs(id);
create index if not exists profiles_org_idx on public.profiles (org_id);

create or replace function public.current_org() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select org_id from public.profiles where id = auth.uid()), public.usm_org_id());
$$;
grant execute on function public.current_org() to anon, authenticated, service_role;

-- Nobody moves themselves (or anyone) between orgs from a client; install-pack does it with the service role.
create or replace function public.profiles_org_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.org_id is distinct from old.org_id and current_user in ('anon', 'authenticated') then
    raise exception 'org_id can only be changed by an administrator';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_org_guard on public.profiles;
create trigger profiles_org_guard before update of org_id on public.profiles
  for each row execute function public.profiles_org_guard();

-- ── 2. Isolation policies ──────────────────────────────────────────────────
do $$
declare t record;
begin
  -- Tables that carry org_id: rows of my org only; new rows land in my org.
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
       and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)
       and c.relname <> 'profiles'
  loop
    execute format('alter table public.%I alter column org_id set default public.current_org()', t.relname);
    execute format('drop policy if exists org_isolation on public.%I', t.relname);
    execute format('create policy org_isolation on public.%I as restrictive for all to authenticated
                      using (org_id = public.current_org()) with check (org_id = public.current_org())', t.relname);
  end loop;

  -- Older tables without org_id hold USM's data: readable and writable by USM members only.
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
       and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)
       and c.relname not in ('profiles', 'orgs', 'playbook_steps', 'person_private', 'share_link_views')
  loop
    execute format('drop policy if exists org_isolation on public.%I', t.relname);
    execute format('create policy org_isolation on public.%I as restrictive for all to authenticated
                      using (public.current_org() = public.usm_org_id()) with check (public.current_org() = public.usm_org_id())', t.relname);
  end loop;
end $$;

-- Children follow their parent's org.
drop policy if exists org_isolation on public.profiles;
create policy org_isolation on public.profiles as restrictive for all to authenticated
  using (id = auth.uid() or org_id = public.current_org());
drop policy if exists org_isolation on public.orgs;
create policy org_isolation on public.orgs as restrictive for all to authenticated
  using (id = public.current_org()) with check (id = public.current_org());
drop policy if exists org_isolation on public.playbook_steps;
create policy org_isolation on public.playbook_steps as restrictive for all to authenticated
  using (exists (select 1 from public.playbooks p where p.id = playbook_id and p.org_id = public.current_org()))
  with check (exists (select 1 from public.playbooks p where p.id = playbook_id and p.org_id = public.current_org()));
drop policy if exists org_isolation on public.person_private;
create policy org_isolation on public.person_private as restrictive for all to authenticated
  using (exists (select 1 from public.people p where p.id = person_id and p.org_id = public.current_org()))
  with check (exists (select 1 from public.people p where p.id = person_id and p.org_id = public.current_org()));
drop policy if exists org_isolation on public.share_link_views;
create policy org_isolation on public.share_link_views as restrictive for all to authenticated
  using (exists (select 1 from public.share_links l where l.id = link_id and l.org_id = public.current_org()));

-- Summaries take the record's org, whoever triggered them.
create or replace function public.mark_summary_stale() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text; v_id uuid;
begin
  if tg_table_name = 'activity' then
    v_type := new.subject_type; v_id := new.subject_id;
  elsif tg_table_name = 'people' then
    v_type := 'person'; v_id := new.id;
  else
    v_type := 'organization'; v_id := new.id;
  end if;
  if v_type in ('person', 'organization') then
    insert into public.record_summaries (org_id, subject_type, subject_id, stale) values (new.org_id, v_type, v_id, true)
    on conflict (subject_type, subject_id) do update set stale = true;
  end if;
  return new;
end;
$$;
revoke execute on function public.mark_summary_stale() from public, anon, authenticated;

-- ── 3. Service-role edges ──────────────────────────────────────────────────
-- The agent's tools run as the asker inside SECURITY DEFINER functions (no RLS), and its
-- knowledge is USM's: only USM members get a profile, so nobody else gets a run token.
create or replace function public.agent_profile_for_slack(p_slack text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'role', p.role, 'ssa_id', p.ssa_id, 'name', p.full_name)
    from public.profiles p
   where p.slack_user_id = p_slack and p.role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader')
     and p.org_id = public.usm_org_id();
$$;
revoke execute on function public.agent_profile_for_slack(text) from public, anon, authenticated;
grant execute on function public.agent_profile_for_slack(text) to service_role;

create or replace function public.agent_profile_by_id(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'role', p.role, 'ssa_id', p.ssa_id, 'name', p.full_name)
    from public.profiles p
   where p.id = p_id and p.role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader')
     and p.org_id = public.usm_org_id();
$$;
revoke execute on function public.agent_profile_by_id(uuid) from public, anon, authenticated;
grant execute on function public.agent_profile_by_id(uuid) to service_role;

-- SQL metric views count USM's own tables (grants, ssas, events have no org_id), so another
-- org may hold them as drafts but not approve them.
alter table public.metric_definitions drop constraint if exists metric_definitions_sql_usm_only;
alter table public.metric_definitions add constraint metric_definitions_sql_usm_only
  check (source_kind <> 'sql' or status <> 'approved' or org_id = '00000000-0000-4000-8000-000000000001'::uuid);

create or replace view public.public_metrics as
  select d.key as metric_key, d.label, d.unit, s.period, s.dims,
         case when s.value is not null and s.value < 5 then null else s.value end as value,
         (s.value is not null and s.value < 5) as suppressed,
         s.computed_at,
         d.org_id
    from public.metric_definitions d
    join public.metric_snapshots s on s.org_id = d.org_id and s.metric_key = d.key
   where d.status = 'approved' and d.public_safe;
grant select on public.public_metrics to anon, authenticated;

-- ── 4. Template packs ──────────────────────────────────────────────────────
create or replace function public.create_org(p_slug text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_slug !~ '^[a-z0-9-]{2,40}$' then raise exception 'slug must be 2-40 lowercase letters, digits or dashes'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name required'; end if;
  select id into v_id from public.orgs where slug = p_slug;
  if v_id is null then
    insert into public.orgs (id, slug, name) values (gen_random_uuid(), p_slug, trim(p_name)) returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- The org's reusable setup, without people, records, Sheet IDs, channels or history.
create or replace function public.export_pack(p_org uuid default '00000000-0000-4000-8000-000000000001')
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pack', 'nonprofit-ops',
    'version', 1,
    'metrics', coalesce((select jsonb_agg(jsonb_build_object(
        'key', key, 'label', label, 'description', description, 'unit', unit, 'source_kind', source_kind,
        'sql_view', sql_view, 'source_key', source_key, 'grain', grain, 'audience', audience,
        'public_safe', public_safe, 'freshness_hours', freshness_hours) order by key)
      from public.metric_definitions where org_id = p_org and status = 'approved'), '[]'::jsonb),
    'dashboards', coalesce((select jsonb_agg(jsonb_build_object(
        'slug', slug, 'title', title, 'description', description, 'audience', audience, 'spec', spec) order by slug)
      from public.dashboards where org_id = p_org and scope = 'org' and status = 'published' and created_by <> 'agent'), '[]'::jsonb),
    'playbooks', coalesce((select jsonb_agg(jsonb_build_object(
        'slug', p.slug, 'title', p.title, 'description', p.description, 'anchor_label', p.anchor_label, 'audience', p.audience,
        'steps', coalesce((select jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'description', s.description,
                                                                'offset_days', s.offset_days, 'owner_role', s.owner_role) order by s.position)
                             from public.playbook_steps s where s.playbook_id = p.id), '[]'::jsonb)) order by p.slug)
      from public.playbooks p where p.org_id = p_org and p.status <> 'archived'), '[]'::jsonb),
    'alert_rules', coalesce((select jsonb_agg(jsonb_build_object(
        'name', name, 'metric_key', metric_key, 'dims', dims, 'op', op, 'threshold', threshold, 'message', message, 'href', href) order by name)
      from public.alert_rules where org_id = p_org), '[]'::jsonb),
    'agent_policies', coalesce((select jsonb_agg(jsonb_build_object(
        'tool', tool, 'kind', kind, 'mode', mode, 'roles', roles, 'daily_limit', daily_limit, 'conditions', conditions, 'description', description) order by tool)
      from public.agent_policies where org_id = p_org), '[]'::jsonb),
    'source_topics', coalesce((select jsonb_agg(jsonb_build_object(
        'topic', topic, 'description', description, 'system', system, 'audience', audience) order by topic)
      from public.source_registry where org_id = p_org), '[]'::jsonb),
    'source_templates', coalesce((select jsonb_agg(jsonb_build_object(
        'key', key, 'kind', kind, 'name', name, 'hint', hint, 'config', config) order by key)
      from public.org_sources where org_id = p_org), '[]'::jsonb)
  );
$$;

-- Adds what the org does not have yet (matched by key/slug/name/tool); never overwrites.
-- Metrics, dashboards and playbooks arrive as draft, alert rules inactive, write tools 'approve'.
-- Source templates are not installed: /portal/setup offers them, because each needs a Sheet ID.
create or replace function public.install_pack(p_org uuid, p_pack jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m jsonb; d jsonb; p jsonb; s jsonb; a jsonb; t jsonb;
  v_pb uuid; v_n int;
  c_m int := 0; c_d int := 0; c_p int := 0; c_a int := 0; c_t int := 0; c_s int := 0;
begin
  if not exists (select 1 from public.orgs where id = p_org) then raise exception 'unknown org'; end if;
  if p_pack->>'pack' is distinct from 'nonprofit-ops' or (p_pack->>'version')::int is distinct from 1 then
    raise exception 'not a nonprofit-ops v1 pack';
  end if;

  for m in select * from jsonb_array_elements(coalesce(p_pack->'metrics', '[]')) loop
    insert into public.metric_definitions (org_id, key, label, description, unit, source_kind, sql_view, source_key, grain,
                                           audience, public_safe, status, freshness_hours)
    values (p_org, m->>'key', m->>'label', m->>'description', coalesce(m->>'unit', 'count'), m->>'source_kind', m->>'sql_view',
            m->>'source_key', coalesce(m->>'grain', 'all'), coalesce(m->>'audience', 'director'),
            coalesce((m->>'public_safe')::boolean, false), 'draft', coalesce((m->>'freshness_hours')::int, 24))
    on conflict (org_id, key) do nothing;
    get diagnostics v_n = row_count; c_m := c_m + v_n;
  end loop;

  for d in select * from jsonb_array_elements(coalesce(p_pack->'dashboards', '[]')) loop
    insert into public.dashboards (org_id, slug, title, description, audience, scope, spec, status, created_by)
    values (p_org, d->>'slug', d->>'title', d->>'description', coalesce(d->>'audience', 'director'), 'org', d->'spec', 'draft', 'template')
    on conflict (org_id, slug) do nothing;
    get diagnostics v_n = row_count; c_d := c_d + v_n;
  end loop;

  for p in select * from jsonb_array_elements(coalesce(p_pack->'playbooks', '[]')) loop
    insert into public.playbooks (org_id, slug, title, description, anchor_label, audience, status)
    values (p_org, p->>'slug', p->>'title', p->>'description', coalesce(p->>'anchor_label', 'Start date'), coalesce(p->>'audience', 'staff'), 'draft')
    on conflict (org_id, slug) do nothing
    returning id into v_pb;
    if v_pb is not null then
      c_p := c_p + 1;
      for s in select * from jsonb_array_elements(coalesce(p->'steps', '[]')) loop
        insert into public.playbook_steps (playbook_id, position, title, description, offset_days, owner_role)
        values (v_pb, (s->>'position')::int, s->>'title', s->>'description', coalesce((s->>'offset_days')::int, 0), s->>'owner_role');
        c_s := c_s + 1;
      end loop;
    end if;
    v_pb := null;
  end loop;

  for a in select * from jsonb_array_elements(coalesce(p_pack->'alert_rules', '[]')) loop
    if exists (select 1 from public.metric_definitions where org_id = p_org and key = a->>'metric_key') then
      insert into public.alert_rules (org_id, name, metric_key, dims, op, threshold, message, href, active, created_by)
      values (p_org, a->>'name', a->>'metric_key', coalesce(a->'dims', '{}'), a->>'op', (a->>'threshold')::numeric,
              a->>'message', a->>'href', false, null)
      on conflict (org_id, name) do nothing;
      get diagnostics v_n = row_count; c_a := c_a + v_n;
    end if;
  end loop;

  for a in select * from jsonb_array_elements(coalesce(p_pack->'agent_policies', '[]')) loop
    insert into public.agent_policies (org_id, tool, kind, mode, roles, daily_limit, conditions, description)
    values (p_org, a->>'tool', a->>'kind',
            case when a->>'kind' = 'write' then 'approve' else coalesce(a->>'mode', 'auto') end,
            coalesce((select array_agg(x) from jsonb_array_elements_text(a->'roles') x), array['director', 'usm_admin', 'sevadaar']),
            (a->>'daily_limit')::int, coalesce(a->'conditions', '{}'), a->>'description')
    on conflict (org_id, tool) do nothing;
  end loop;

  for t in select * from jsonb_array_elements(coalesce(p_pack->'source_topics', '[]')) loop
    insert into public.source_registry (org_id, topic, description, system, audience)
    values (p_org, t->>'topic', t->>'description', coalesce(t->>'system', 'other'), coalesce(t->>'audience', 'staff'))
    on conflict (org_id, topic) do nothing;
    get diagnostics v_n = row_count; c_t := c_t + v_n;
  end loop;

  return jsonb_build_object('metrics', c_m, 'dashboards', c_d, 'playbooks', c_p, 'steps', c_s, 'alert_rules', c_a, 'source_topics', c_t);
end;
$$;

revoke execute on function public.create_org(text, text) from public, anon, authenticated;
revoke execute on function public.export_pack(uuid) from public, anon, authenticated;
revoke execute on function public.install_pack(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_org(text, text), public.export_pack(uuid), public.install_pack(uuid, jsonb) to service_role;


-- ── 5. Approvals stay inside their org ─────────────────────────────────────
-- request_approval (027) with one change: a metric proposal finds the metric in the asker's org.
create or replace function public.request_approval(p_kind text, p_payload jsonb, p_sikhi boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_type text := p_payload ->> 'type';
  v_target uuid;
  v_tbl text;
  v_patch jsonb;
  v_row jsonb;
  v_before jsonb := '{}'::jsonb;
  v_summary text := nullif(left(trim(coalesce(p_payload ->> 'summary', '')), 300), '');
  k text;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;

  if p_kind = 'record_change' then
    if v_type not in ('person', 'organization') then raise exception 'type must be person or organization' using errcode = '22023'; end if;
    v_tbl := case v_type when 'person' then 'people' else 'organizations' end;
    v_target := (p_payload ->> 'id')::uuid;
    if not public.can_see_subject(v_type, v_target) then raise exception 'record not found' using errcode = 'P0002'; end if;
    v_patch := p_payload -> 'patch';
  elsif p_kind = 'grant_stage' then
    v_tbl := 'grants';
    v_target := (p_payload ->> 'grant_id')::uuid;
    if coalesce(p_payload ->> 'stage', '') not in ('research', 'selected', 'waiting_approval', 'draft_zero', 'consulting_review', 'submitted', 'awarded', 'declined', 'reporting_due') then
      raise exception 'unknown grant stage' using errcode = '22023';
    end if;
    if not exists (select 1 from public.grants where id = v_target) then raise exception 'grant not found' using errcode = 'P0002'; end if;
    v_patch := jsonb_build_object('stage', p_payload ->> 'stage');
  elsif p_kind = 'metric' then
    v_tbl := 'metric_definitions';
    select id into v_target from public.metric_definitions where key = p_payload ->> 'key' and org_id = public.current_org();
    if v_target is null then raise exception 'unknown metric' using errcode = 'P0002'; end if;
    v_patch := p_payload -> 'patch';
  elsif p_kind = 'dashboard' then
    v_tbl := 'dashboards';
    v_target := (p_payload ->> 'dashboard_id')::uuid;
    if not exists (select 1 from public.dashboards where id = v_target and (owner_id = auth.uid() or public.is_director())) then
      raise exception 'dashboard not found' using errcode = 'P0002';
    end if;
    v_patch := coalesce(p_payload -> 'patch', '{}'::jsonb);
  elsif p_kind = 'email_draft' then
    if coalesce(trim(p_payload ->> 'subject'), '') = '' or coalesce(trim(p_payload ->> 'body'), '') = '' then
      raise exception 'a subject and body are required' using errcode = '22023';
    end if;
  elsif p_kind = 'task_create' then
    -- A batch of new tasks (e.g. from meeting notes). Each title is required; owner, due date,
    -- project and chapter are optional and checked here.
    if jsonb_typeof(p_payload -> 'tasks') <> 'array' or jsonb_array_length(p_payload -> 'tasks') not between 1 and 20 then
      raise exception 'propose 1 to 20 tasks' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(p_payload -> 'tasks') t
                where coalesce(trim(t ->> 'title'), '') = '' or char_length(t ->> 'title') > 200
                   or (t ? 'due_date' and nullif(t ->> 'due_date', '') is not null and (t ->> 'due_date') !~ '^\d{4}-\d{2}-\d{2}$')
                   or (nullif(t ->> 'owner_id', '') is not null and not exists (
                         select 1 from public.profiles p where p.id::text = t ->> 'owner_id' and p.role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader')))
                   or (nullif(t ->> 'project_id', '') is not null and not exists (select 1 from public.projects p where p.id::text = t ->> 'project_id'))
                   or (nullif(t ->> 'ssa_id', '') is not null and not exists (select 1 from public.ssas s where s.id::text = t ->> 'ssa_id'))) then
      raise exception 'each task needs a title (200 characters at most); owner, project, chapter and due date must be real' using errcode = '22023';
    end if;
  elsif p_kind = 'skill_change' then
    if coalesce(p_payload ->> 'skill', '') !~ '^[a-z][a-z0-9-]{2,40}$' then
      raise exception 'skill names are lowercase words joined by dashes' using errcode = '22023';
    end if;
    if char_length(coalesce(p_payload ->> 'body', '')) not between 20 and 20000 then
      raise exception 'the skill text must be 20 to 20,000 characters' using errcode = '22023';
    end if;
    -- The Sikhi gate skill itself is always reviewed by a Sikhi reviewer.
    p_sikhi := p_sikhi or p_payload ->> 'skill' = 'sikhi-gate'
            or (p_payload ->> 'body') ~* '\m(gurbani|shabad|hukamnama|gurmat|ardas|japji|salok|gurpurab|gurpurb)\M';
  else
    raise exception 'unknown approval kind %', p_kind using errcode = '22023';
  end if;

  if v_tbl is not null then
    if v_patch is not null and jsonb_typeof(v_patch) = 'object' then
      for k in select jsonb_object_keys(v_patch) loop
        if not (k = any(public.patchable_columns(v_tbl))) or (v_tbl = 'dashboards' and k in ('status', 'version')) then
          raise exception 'field % cannot be changed this way', k using errcode = '22023';
        end if;
      end loop;
    elsif p_kind <> 'dashboard' then
      raise exception 'nothing to change' using errcode = '22023';
    end if;
    if p_kind <> 'dashboard' and v_patch = '{}'::jsonb then raise exception 'nothing to change' using errcode = '22023'; end if;
    execute format('select to_jsonb(t) from public.%I t where id = $1', v_tbl) into v_row using v_target;
    if v_row is null then raise exception 'record not found' using errcode = 'P0002'; end if;
    for k in select jsonb_object_keys(coalesce(v_patch, '{}'::jsonb)) loop
      v_before := v_before || jsonb_build_object(k, v_row -> k);
    end loop;
  end if;

  if p_kind = 'dashboard' then
    update public.dashboards set status = 'pending' where id = v_target;
  end if;
  if p_kind = 'skill_change' then
    select to_jsonb(coalesce(s.body, '(the version in the repository: agent/skills/' || (p_payload ->> 'skill') || '/SKILL.md)')) into v_before
      from (select (select body from public.agent_skills where org_id = '00000000-0000-4000-8000-000000000001' and name = p_payload ->> 'skill') as body) s;
  end if;

  insert into public.approvals (kind, target_ref, payload, diff, requested_by, requested_by_profile, reviewer_role)
  values (p_kind,
          case when v_target is null then '{}'::jsonb else jsonb_build_object('type', coalesce(v_type, v_tbl), 'id', v_target::text) end,
          p_payload || jsonb_build_object('summary', coalesce(v_summary, initcap(replace(p_kind, '_', ' ')))),
          case when p_kind = 'skill_change' then jsonb_build_object('before', v_before, 'after', p_payload ->> 'body')
               when v_tbl is null then jsonb_build_object('after', p_payload)
               else jsonb_build_object('before', v_before, 'after', v_patch) end,
          auth.uid()::text, auth.uid(),
          case when p_sikhi then 'sikhi' else 'director' end)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then raise exception 'a change for this record is already waiting' using errcode = '23505'; end if;
  return v_id;
end;
$$;
revoke execute on function public.request_approval(text, jsonb, boolean) from public, anon;
grant execute on function public.request_approval(text, jsonb, boolean) to authenticated;

-- An approval may only point at a record of its own org (older tables without org_id are USM's),
-- and only people of that org may decide or revert it. Service-role writes (sync, mirrors) pass.
create or replace function public.approvals_org_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tbl text; v_ok boolean;
begin
  if tg_op = 'UPDATE' then
    if auth.uid() is not null and old.org_id is distinct from public.current_org() then
      raise exception 'this approval belongs to another organization' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.target_ref ? 'id' and new.target_ref ? 'type' then
    v_tbl := case new.target_ref ->> 'type' when 'person' then 'people' when 'organization' then 'organizations'
                                           else new.target_ref ->> 'type' end;
    if to_regclass('public.' || quote_ident(v_tbl)) is not null then
      if exists (select 1 from pg_attribute where attrelid = to_regclass('public.' || quote_ident(v_tbl)) and attname = 'org_id' and not attisdropped) then
        execute format('select exists (select 1 from public.%I where id = $1 and org_id = $2)', v_tbl)
          into v_ok using (new.target_ref ->> 'id')::uuid, new.org_id;
      else
        v_ok := new.org_id = public.usm_org_id();
      end if;
      if not v_ok then raise exception 'not found' using errcode = 'P0002'; end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.approvals_org_guard() from public, anon, authenticated;
drop trigger if exists approvals_org_guard on public.approvals;
create trigger approvals_org_guard before insert or update on public.approvals
  for each row execute function public.approvals_org_guard();
