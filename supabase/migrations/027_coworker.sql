-- 027: proactive coworker (still behind the same flag as 026).
--
--   task_create   approval kind: a batch of tasks (e.g. pulled from meeting notes). Approve creates
--                 them; revert deletes them.
--   skill_change  approval kind: new text for one of the agent's Skills. Approve stores it in
--                 agent_skills (scripts/sync-skills.ts writes it to agent/skills/ for `ant apply`);
--                 revert puts the previous text back. The sikhi-gate skill always needs a Sikhi reviewer.
--   agent tools   propose_tasks, propose_skill_change, get_record_summary.
--   record_summaries  cached "What we know" text per person/org, built only from that record's own
--                 fields and timeline (usm-summaries). Marked stale when its timeline changes.
--   agent_configs.routine_profile_id  whose permissions scheduled agent posts use.
--
-- request_approval / approval_apply / approval_revert / agent_tool are 025/026's functions with
-- the new branches added; every existing branch is unchanged.

-- ── 1. Approval kinds ──────────────────────────────────────────────────────
alter table public.approvals drop constraint if exists approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in (
  'site_edit', 'content_change', 'staged_update',
  'record_merge', 'record_change', 'dashboard', 'metric', 'grant_stage', 'email_draft', 'skill_change', 'task_create'
));

-- ── 2. Agent skills (approved text) ────────────────────────────────────────
create table if not exists public.agent_skills (
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  name        text not null check (name ~ '^[a-z][a-z0-9-]{2,40}$'),
  description text,
  body        text not null check (char_length(body) between 20 and 20000),
  version     int not null default 1,
  approval_id uuid references public.approvals(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (org_id, name)
);
drop trigger if exists agent_skills_updated_at on public.agent_skills;
create trigger agent_skills_updated_at before update on public.agent_skills for each row execute function public.set_updated_at();
alter table public.agent_skills enable row level security;
drop policy if exists agent_skills_staff_read on public.agent_skills;
create policy agent_skills_staff_read on public.agent_skills for select using (public.is_staff());
-- Changed only through an approved skill_change.
revoke insert, update, delete on public.agent_skills from anon, authenticated;

-- ── 3. Record summaries ────────────────────────────────────────────────────
create table if not exists public.record_summaries (
  org_id       uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  subject_type text not null check (subject_type in ('person', 'organization')),
  subject_id   uuid not null,
  summary      text check (char_length(summary) <= 4000),
  source_hash  text,
  model        text,
  stale        boolean not null default true,
  generated_at timestamptz,
  error        text,
  primary key (subject_type, subject_id)
);
alter table public.record_summaries enable row level security;
drop policy if exists record_summaries_read on public.record_summaries;
create policy record_summaries_read on public.record_summaries for select
  using (public.is_staff() and public.can_see_subject(subject_type, subject_id));
revoke insert, update, delete on public.record_summaries from anon, authenticated;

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
    insert into public.record_summaries (subject_type, subject_id, stale) values (v_type, v_id, true)
    on conflict (subject_type, subject_id) do update set stale = true;
  end if;
  return new;
end;
$$;
revoke execute on function public.mark_summary_stale() from public, anon, authenticated;
drop trigger if exists activity_summary_stale on public.activity;
create trigger activity_summary_stale after insert on public.activity for each row execute function public.mark_summary_stale();
drop trigger if exists people_summary_stale on public.people;
create trigger people_summary_stale after insert or update of display_name, tags, next_step, next_step_due, last_contact_on, notes on public.people
  for each row execute function public.mark_summary_stale();
drop trigger if exists organizations_summary_stale on public.organizations;
create trigger organizations_summary_stale after insert or update of name, tags, website, next_step, next_step_due, last_contact_on, notes on public.organizations
  for each row execute function public.mark_summary_stale();

-- What usm-summaries reads for one record: its staff-visible fields and latest timeline only.
-- Never person_private, never donor amounts.
create or replace function public.summary_input(p_type text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'type', p_type,
    'record', case p_type
      when 'person' then (select jsonb_build_object('name', x.display_name, 'kind', x.kind, 'tags', x.tags, 'next_step', x.next_step,
                                                     'next_step_due', x.next_step_due, 'last_contact_on', x.last_contact_on, 'notes', left(x.notes, 2000))
                            from public.people x where x.id = p_id)
      else (select jsonb_build_object('name', x.name, 'kind', x.kind, 'tags', x.tags, 'website', x.website, 'next_step', x.next_step,
                                      'next_step_due', x.next_step_due, 'last_contact_on', x.last_contact_on, 'notes', left(x.notes, 2000))
              from public.organizations x where x.id = p_id) end,
    'links', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'from_type', r.from_type, 'to_type', r.to_type)), '[]'::jsonb)
                from (select * from public.relationships
                       where (from_type = p_type and from_id = p_id) or (to_type = p_type and to_id = p_id) limit 30) r),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object('on', a.created_at::date, 'verb', a.verb, 'summary', left(a.summary, 300)) order by a.created_at desc), '[]'::jsonb)
                   from (select * from public.activity where subject_type = p_type and subject_id = p_id order by created_at desc limit 25) a));
$$;
revoke execute on function public.summary_input(text, uuid) from public, anon, authenticated;
grant execute on function public.summary_input(text, uuid) to service_role;

-- Seed rows for records that have none yet, so the first run fills them.
insert into public.record_summaries (subject_type, subject_id, stale)
select 'person', id, true from public.people
on conflict do nothing;
insert into public.record_summaries (subject_type, subject_id, stale)
select 'organization', id, true from public.organizations
on conflict do nothing;

-- ── 4. Routine profile + lookups ───────────────────────────────────────────
alter table public.agent_configs add column if not exists routine_profile_id uuid references public.profiles(id) on delete set null;

create or replace function public.agent_profile_by_id(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'role', p.role, 'ssa_id', p.ssa_id, 'name', p.full_name)
    from public.profiles p
   where p.id = p_id and p.role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader');
$$;
revoke execute on function public.agent_profile_by_id(uuid) from public, anon, authenticated;
grant execute on function public.agent_profile_by_id(uuid) to service_role;

-- ── 5. New agent tools ─────────────────────────────────────────────────────
insert into public.agent_policies (tool, kind, mode, roles, daily_limit, description) values
  ('propose_tasks',        'write', 'approve', array['director', 'usm_admin', 'sevadaar'], 20, 'Propose new tasks (e.g. from meeting notes).'),
  ('propose_skill_change', 'write', 'approve', array['director', 'usm_admin'], 10, 'Propose new text for one of the agent''s skills.'),
  ('get_record_summary',   'read',  'auto',    array['director', 'usm_admin', 'sevadaar'], null, 'The cached "What we know" summary of a person or organization.')
on conflict (org_id, tool) do nothing;

create or replace function public.agent_tool_exec_more(p_tool text, p_args jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_appr uuid;
  v_type text := p_args ->> 'type';
  v_id uuid;
  v_row public.record_summaries;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_tool = 'get_record_summary' then
    v_id := (p_args ->> 'id')::uuid;
    if v_type not in ('person', 'organization') or not public.can_see_subject(v_type, v_id) then
      raise exception 'record not found' using errcode = 'P0002';
    end if;
    select * into v_row from public.record_summaries where subject_type = v_type and subject_id = v_id;
    return jsonb_build_object('summary', v_row.summary, 'generated_at', v_row.generated_at,
                              'stale', coalesce(v_row.stale, true),
                              'note', 'Built only from this record''s own fields and timeline.');
  elsif p_tool = 'propose_tasks' then
    v_appr := public.request_approval('task_create', jsonb_build_object(
      'tasks', p_args -> 'tasks', 'source', left(coalesce(p_args ->> 'source', 'agent'), 200),
      'summary', coalesce(p_args ->> 'summary', jsonb_array_length(coalesce(p_args -> 'tasks', '[]'::jsonb)) || ' proposed task(s)'),
      'via', 'agent'));
  elsif p_tool = 'propose_skill_change' then
    v_appr := public.request_approval('skill_change', jsonb_build_object(
      'skill', p_args ->> 'skill', 'body', p_args ->> 'body', 'description', p_args ->> 'description',
      'summary', coalesce(p_args ->> 'summary', 'Skill change: ' || coalesce(p_args ->> 'skill', '')), 'via', 'agent'));
  else
    raise exception 'unknown tool %', p_tool using errcode = '22023';
  end if;
  return jsonb_build_object('approval_id', v_appr, 'status', 'pending',
                            'note', 'Proposed. Nothing changes until a director approves it in the portal Review queue.');
end;
$$;
revoke execute on function public.agent_tool_exec_more(text, jsonb) from public, anon, authenticated;

-- ── 6. Functions with the new branches ─────────────────────────────────────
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
    select id into v_target from public.metric_definitions where key = p_payload ->> 'key' and org_id = '00000000-0000-4000-8000-000000000001';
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

create or replace function public.approval_apply(r public.approvals) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_type text := r.payload ->> 'type';
  v_keep uuid := (r.payload ->> 'keep')::uuid;
  v_drop uuid := (r.payload ->> 'drop')::uuid;
  v_row jsonb; v_priv jsonb; v_keep_before jsonb;
  v_tbl text; v_id uuid; v_patch jsonb; v_before jsonb;
  v_rel_from uuid[]; v_rel_to uuid[]; v_rel_dup jsonb; v_act uuid[]; v_grants uuid[] := '{}';
  v_copied boolean := false;
begin
  if r.kind = 'record_merge' then
    if v_type = 'person' then
      select to_jsonb(p) into v_row from public.people p where id = v_drop;
      select to_jsonb(p) into v_keep_before from public.people p where id = v_keep;
      select to_jsonb(x) into v_priv from public.person_private x where person_id = v_drop;
    else
      select to_jsonb(o) into v_row from public.organizations o where id = v_drop;
      select to_jsonb(o) into v_keep_before from public.organizations o where id = v_keep;
    end if;
    if v_row is null or v_keep_before is null then raise exception 'one of the records no longer exists' using errcode = 'P0002'; end if;

    -- Links that would become duplicates are kept in the diff and removed; the rest move.
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rel_dup from public.relationships x
     where (x.from_type = v_type and x.from_id = v_drop and exists (select 1 from public.relationships y
              where y.from_type = v_type and y.from_id = v_keep and y.kind = x.kind and y.to_type = x.to_type and y.to_id = x.to_id))
        or (x.to_type = v_type and x.to_id = v_drop and exists (select 1 from public.relationships y
              where y.to_type = v_type and y.to_id = v_keep and y.kind = x.kind and y.from_type = x.from_type and y.from_id = x.from_id))
        or (x.from_type = v_type and x.from_id = v_drop and x.to_type = v_type and x.to_id = v_keep)
        or (x.to_type = v_type and x.to_id = v_drop and x.from_type = v_type and x.from_id = v_keep);
    delete from public.relationships where id in (select (e ->> 'id')::uuid from jsonb_array_elements(v_rel_dup) e);

    with m as (update public.relationships set from_id = v_keep where from_type = v_type and from_id = v_drop returning id)
    select coalesce(array_agg(id), '{}') into v_rel_from from m;
    with m as (update public.relationships set to_id = v_keep where to_type = v_type and to_id = v_drop returning id)
    select coalesce(array_agg(id), '{}') into v_rel_to from m;
    with m as (update public.activity set subject_id = v_keep where subject_type = v_type and subject_id = v_drop returning id)
    select coalesce(array_agg(id), '{}') into v_act from m;

    if v_type = 'person' then
      -- Fill blanks on the kept record; union the tags; carry the private row over if it has none.
      update public.people k set
        tags = (select coalesce(array_agg(distinct t), '{}') from unnest(k.tags || array(select jsonb_array_elements_text(v_row -> 'tags'))) t),
        owner_id = coalesce(k.owner_id, (v_row ->> 'owner_id')::uuid),
        next_step = coalesce(k.next_step, v_row ->> 'next_step'),
        next_step_due = coalesce(k.next_step_due, (v_row ->> 'next_step_due')::date),
        last_contact_on = greatest(k.last_contact_on, (v_row ->> 'last_contact_on')::date),
        sensitivity = case when 'director' in (k.sensitivity, v_row ->> 'sensitivity') then 'director' else 'staff' end
       where k.id = v_keep;
      delete from public.people where id = v_drop;  -- frees profile_id / donor_id
      update public.people k set
        donor_id = coalesce(k.donor_id, (v_row ->> 'donor_id')::uuid),
        profile_id = coalesce(k.profile_id, (v_row ->> 'profile_id')::uuid)
       where k.id = v_keep;
      if v_priv is not null and not exists (select 1 from public.person_private where person_id = v_keep) then
        insert into public.person_private (person_id, email, phone, address, guardian_name, guardian_contact)
        values (v_keep, v_priv ->> 'email', v_priv ->> 'phone', v_priv ->> 'address', v_priv ->> 'guardian_name', v_priv ->> 'guardian_contact');
        v_copied := true;
      end if;
    else
      with m as (update public.grants set organization_id = v_keep where organization_id = v_drop returning id)
      select coalesce(array_agg(id), '{}') into v_grants from m;
      update public.organizations k set
        tags = (select coalesce(array_agg(distinct t), '{}') from unnest(k.tags || array(select jsonb_array_elements_text(v_row -> 'tags'))) t),
        owner_id = coalesce(k.owner_id, (v_row ->> 'owner_id')::uuid),
        website = coalesce(k.website, v_row ->> 'website'),
        next_step = coalesce(k.next_step, v_row ->> 'next_step'),
        next_step_due = coalesce(k.next_step_due, (v_row ->> 'next_step_due')::date),
        last_contact_on = greatest(k.last_contact_on, (v_row ->> 'last_contact_on')::date),
        sensitivity = case when 'director' in (k.sensitivity, v_row ->> 'sensitivity') then 'director' else 'staff' end
       where k.id = v_keep;
      delete from public.organizations where id = v_drop;
      update public.organizations k set donor_id = coalesce(k.donor_id, (v_row ->> 'donor_id')::uuid) where k.id = v_keep;
    end if;

    insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload)
    values (r.org_id, v_type, v_keep, 'merged', r.payload ->> 'summary', jsonb_build_object('approval_id', r.id));

    return jsonb_build_object(
      'diff', jsonb_build_object('dropped', v_row, 'dropped_private', v_priv, 'keep_before', v_keep_before,
                                 'rel_from', to_jsonb(v_rel_from), 'rel_to', to_jsonb(v_rel_to), 'rel_dup', v_rel_dup,
                                 'activity', to_jsonb(v_act), 'grants', to_jsonb(v_grants),
                                 'copied_private', v_copied),
      'applied_ref', jsonb_build_object('table', case v_type when 'person' then 'people' else 'organizations' end, 'id', v_keep));
  end if;

  if r.kind in ('record_change', 'grant_stage', 'metric', 'dashboard') then
    v_tbl := case r.kind when 'record_change' then case v_type when 'person' then 'people' else 'organizations' end
                         when 'grant_stage' then 'grants' when 'metric' then 'metric_definitions' else 'dashboards' end;
    v_id := (r.target_ref ->> 'id')::uuid;
    v_patch := case r.kind when 'grant_stage' then jsonb_build_object('stage', r.payload ->> 'stage')
                           else r.payload -> 'patch' end;
    if r.kind = 'dashboard' then
      v_patch := coalesce(v_patch, '{}'::jsonb) || jsonb_build_object('status', 'published',
        'version', (select version + 1 from public.dashboards where id = v_id));
    end if;
    if r.kind = 'grant_stage' then
      -- Through move_grant_stage so grant_stage_history records the move.
      v_before := jsonb_build_object('stage', (select stage from public.grants where id = v_id));
      perform public.move_grant_stage(v_id, v_patch ->> 'stage');
    else
      v_before := public.apply_patch(v_tbl, v_id, v_patch);
    end if;
    if r.kind = 'record_change' then
      insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload)
      values (r.org_id, v_type, v_id, 'updated', coalesce(r.payload ->> 'summary', 'Change approved'), jsonb_build_object('approval_id', r.id));
    end if;
    return jsonb_build_object('diff', jsonb_build_object('before', v_before, 'after', v_patch),
                              'applied_ref', jsonb_build_object('table', v_tbl, 'id', v_id));
  end if;
  if r.kind = 'email_draft' then
    -- Approval clears the draft to send. Sending stays a person's step (Mailchimp); nothing is sent from here.
    return jsonb_build_object('diff', jsonb_build_object('after', r.payload),
                              'applied_ref', jsonb_build_object('ready_to_send', true));
  end if;
  if r.kind = 'task_create' then
    with ins as (
      insert into public.tasks (org_id, title, description, status, owner_id, due_date, project_id, ssa_id)
      select r.org_id, left(trim(t ->> 'title'), 200), nullif(t ->> 'description', ''), 'todo',
             nullif(t ->> 'owner_id', '')::uuid, nullif(t ->> 'due_date', '')::date,
             nullif(t ->> 'project_id', '')::uuid, nullif(t ->> 'ssa_id', '')::uuid
        from jsonb_array_elements(r.payload -> 'tasks') t
      returning id)
    select coalesce(array_agg(id), '{}') into v_act from ins;
    return jsonb_build_object('diff', jsonb_build_object('after', r.payload -> 'tasks', 'task_ids', to_jsonb(v_act)),
                              'applied_ref', jsonb_build_object('table', 'tasks', 'ids', to_jsonb(v_act)));
  end if;
  if r.kind = 'skill_change' then
    select to_jsonb(s) into v_before from public.agent_skills s where s.org_id = r.org_id and s.name = r.payload ->> 'skill';
    insert into public.agent_skills (org_id, name, description, body, version, approval_id)
    values (r.org_id, r.payload ->> 'skill', nullif(r.payload ->> 'description', ''), r.payload ->> 'body', 1, r.id)
    on conflict (org_id, name) do update
      set body = excluded.body, description = coalesce(excluded.description, public.agent_skills.description),
          version = public.agent_skills.version + 1, approval_id = r.id;
    return jsonb_build_object('diff', jsonb_build_object('before', v_before, 'after', r.payload ->> 'body'),
                              'applied_ref', jsonb_build_object('table', 'agent_skills', 'name', r.payload ->> 'skill'));
  end if;
  raise exception 'no apply step for approval kind %', r.kind using errcode = '22023';
end;
$$;
revoke execute on function public.approval_apply(public.approvals) from public, anon, authenticated;

create or replace function public.approval_revert(r public.approvals) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_type text := r.payload ->> 'type';
  v_keep uuid := (r.payload ->> 'keep')::uuid;
  v_drop uuid := (r.payload ->> 'drop')::uuid;
  d jsonb := r.diff;
begin
  if r.kind = 'record_merge' then
    if v_type = 'person' then
      -- Restore the kept record first (frees donor_id / profile_id), then the dropped one.
      update public.people k set
        tags = (select coalesce(array_agg(t), '{}') from jsonb_array_elements_text(d -> 'keep_before' -> 'tags') t),
        owner_id = (d -> 'keep_before' ->> 'owner_id')::uuid,
        next_step = d -> 'keep_before' ->> 'next_step',
        next_step_due = (d -> 'keep_before' ->> 'next_step_due')::date,
        last_contact_on = (d -> 'keep_before' ->> 'last_contact_on')::date,
        sensitivity = d -> 'keep_before' ->> 'sensitivity',
        donor_id = (d -> 'keep_before' ->> 'donor_id')::uuid,
        profile_id = (d -> 'keep_before' ->> 'profile_id')::uuid
       where k.id = v_keep;
      insert into public.people select * from jsonb_populate_record(null::public.people, d -> 'dropped');
      if d -> 'dropped_private' is not null and jsonb_typeof(d -> 'dropped_private') = 'object' then
        insert into public.person_private select * from jsonb_populate_record(null::public.person_private, d -> 'dropped_private')
        on conflict (person_id) do nothing;
        -- Remove the copy made on the kept record if the kept record had no private row before.
        if coalesce((d ->> 'copied_private')::boolean, false) then
          delete from public.person_private where person_id = v_keep;
        end if;
      end if;
    else
      update public.organizations k set
        tags = (select coalesce(array_agg(t), '{}') from jsonb_array_elements_text(d -> 'keep_before' -> 'tags') t),
        owner_id = (d -> 'keep_before' ->> 'owner_id')::uuid,
        website = d -> 'keep_before' ->> 'website',
        next_step = d -> 'keep_before' ->> 'next_step',
        next_step_due = (d -> 'keep_before' ->> 'next_step_due')::date,
        last_contact_on = (d -> 'keep_before' ->> 'last_contact_on')::date,
        sensitivity = d -> 'keep_before' ->> 'sensitivity',
        donor_id = (d -> 'keep_before' ->> 'donor_id')::uuid
       where k.id = v_keep;
      insert into public.organizations select * from jsonb_populate_record(null::public.organizations, d -> 'dropped');
      update public.grants set organization_id = v_drop
       where id in (select (x)::uuid from jsonb_array_elements_text(d -> 'grants') x);
    end if;
    update public.relationships set from_id = v_drop where id in (select (x)::uuid from jsonb_array_elements_text(d -> 'rel_from') x);
    update public.relationships set to_id = v_drop where id in (select (x)::uuid from jsonb_array_elements_text(d -> 'rel_to') x);
    insert into public.relationships select * from jsonb_populate_recordset(null::public.relationships, d -> 'rel_dup')
    on conflict do nothing;
    update public.activity set subject_id = v_drop where id in (select (x)::uuid from jsonb_array_elements_text(d -> 'activity') x);
    insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload)
    values (r.org_id, v_type, v_keep, 'unmerged', 'Merge reverted: ' || coalesce(r.payload ->> 'summary', ''), jsonb_build_object('approval_id', r.id));
    return;
  end if;

  if r.kind in ('record_change', 'grant_stage', 'metric', 'dashboard') then
    if r.kind = 'grant_stage' then
      perform public.move_grant_stage((r.applied_ref ->> 'id')::uuid, d -> 'before' ->> 'stage');
    else
      perform public.apply_patch(r.applied_ref ->> 'table', (r.applied_ref ->> 'id')::uuid, d -> 'before');
    end if;
    if r.kind = 'record_change' then
      insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload)
      values (r.org_id, v_type, (r.applied_ref ->> 'id')::uuid, 'reverted', 'Change reverted: ' || coalesce(r.payload ->> 'summary', ''), jsonb_build_object('approval_id', r.id));
    end if;
    return;
  end if;
  if r.kind = 'email_draft' then
    return;  -- Revert withdraws the go-ahead; the approval row records it.
  end if;
  if r.kind = 'task_create' then
    -- Removes the tasks the approval made (work logged on them goes with them).
    delete from public.tasks where id in (select (x)::uuid from jsonb_array_elements_text(d -> 'task_ids') x);
    return;
  end if;
  if r.kind = 'skill_change' then
    if d -> 'before' is null or jsonb_typeof(d -> 'before') <> 'object' then
      delete from public.agent_skills where org_id = r.org_id and name = r.payload ->> 'skill';
    else
      update public.agent_skills
         set body = d -> 'before' ->> 'body', description = d -> 'before' ->> 'description',
             version = version + 1, approval_id = (d -> 'before' ->> 'approval_id')::uuid
       where org_id = r.org_id and name = r.payload ->> 'skill';
    end if;
    return;
  end if;
  raise exception 'approval kind % cannot be reverted', r.kind using errcode = '22023';
end;
$$;
revoke execute on function public.approval_revert(public.approvals) from public, anon, authenticated;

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
      if p_tool in ('propose_tasks', 'propose_skill_change', 'get_record_summary') then
        v_res := public.agent_tool_exec_more(p_tool, coalesce(p_args, '{}'::jsonb));
      else
        v_res := public.agent_tool_exec(p_tool, coalesce(p_args, '{}'::jsonb));
      end if;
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

-- ── 7. Hourly summary refresh (same Vault secrets as 021/025) ─────────────
create or replace function public.invoke_usm_summaries()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  begin
    select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'project_url' limit 1;
    select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  exception when others then
    raise notice 'invoke_usm_summaries: cannot read Vault (%): %', sqlstate, sqlerrm;
    return;
  end;
  if coalesce(btrim(v_url), '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'invoke_usm_summaries: Vault secret project_url or cron_secret is missing';
    return;
  end if;
  begin
    perform net.http_post(
      url                  := rtrim(btrim(v_url), '/') || '/functions/v1/usm-summaries',
      body                 := '{}'::jsonb,
      headers              := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      timeout_milliseconds := 55000
    );
  exception when others then
    raise notice 'invoke_usm_summaries: net.http_post failed (%): %', sqlstate, sqlerrm;
  end;
end;
$$;
revoke execute on function public.invoke_usm_summaries() from public, anon, authenticated;

do $$
declare r record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice '027: pg_cron and/or pg_net not installed; skipping the summaries schedule.';
    return;
  end if;
  for r in select jobid from cron.job where jobname = 'usm_summaries' loop
    perform cron.unschedule(r.jobid);
  end loop;
  perform cron.schedule('usm_summaries', '23 * * * *', $cmd$select public.invoke_usm_summaries()$cmd$);
end $$;
