-- 025: actions. Approvals for record edits, grant stages, metric definitions, dashboards
-- and email drafts; data-gap metrics; alert rules; staff-built dashboards; funder share links.
--
--   request_approval()   staff propose a change; a director approves it in Review
--                        (Sikhi gate when flagged). Each kind applies and reverts in SQL.
--   apply_patch()        one guarded column-by-column update used by those kinds
--   gap metrics          chapters with no contact, past events with no attendance, grants with no owner
--   alert_rules          threshold rules over metric_snapshots, checked hourly by usm-metrics ?job=alerts;
--                        seeded inactive so a director turns each one on
--   dashboards           staff create and edit their own drafts; publishing goes through approval
--                        (directors may publish staff/director dashboards directly)
--   share_links          token hash, one dashboard, expiry, revoke, view log; read by /share/[token]
--                        with the service role, limited to public_safe or listed metrics
--
-- Safe to re-run.

-- ── 1. Gap metrics (copied verbatim from metrics/sql/*.sql) ────────────────
create or replace view public.metric_gap_chapters_no_contact as
  with gaps as (
    select s.id as ssa_id
      from public.ssas s
     where coalesce(s.is_current, true)
       and not exists (select 1 from public.events e
                        where e.ssa_id = s.id and e.starts_at >= now() - interval '90 days')
       and not exists (select 1 from public.support_requests r
                        where r.ssa_id = s.id and r.created_at >= now() - interval '90 days')
       and not exists (select 1 from public.activity a
                        where a.ssa_id = s.id and a.created_at >= now() - interval '90 days')
  )
  select 'last-90d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('tables', jsonb_build_array('ssas', 'events', 'support_requests', 'activity'),
                            'window_days', 90) as source_ref
    from gaps
  union all
  select 'last-90d', jsonb_build_object('ssa_id', ssa_id), 1::numeric,
         jsonb_build_object('table', 'ssas', 'id', ssa_id)
    from gaps;

create or replace view public.metric_gap_events_no_attendance as
  with gaps as (
    select e.id as event_id, e.ssa_id
      from public.events e
     where e.starts_at < now() and e.starts_at >= now() - interval '180 days'
       and e.attendance_count is null
       and coalesce(e.status, 'approved') <> 'rejected'
  )
  select 'last-180d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'events', 'column', 'attendance_count', 'window_days', 180) as source_ref
    from gaps
  union all
  select 'last-180d', jsonb_build_object('event_id', event_id), 1::numeric,
         jsonb_build_object('table', 'events', 'id', event_id, 'ssa_id', ssa_id)
    from gaps;

create or replace view public.metric_gap_grants_no_owner as
  with gaps as (
    select g.id as grant_id
      from public.grants g
     where not g.is_example and g.owner_id is null
       and g.stage not in ('awarded', 'declined')
  )
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants', 'column', 'owner_id') as source_ref
    from gaps
  union all
  select 'all', jsonb_build_object('grant_id', grant_id), 1::numeric,
         jsonb_build_object('table', 'grants', 'id', grant_id)
    from gaps;

insert into public.metric_definitions
  (key, label, description, unit, source_kind, sql_view, audience, public_safe, status, freshness_hours)
values
  ('gap_chapters_no_contact', 'Chapters with no contact in 90 days', 'Current chapters with no event, help request or logged activity in the last 90 days; one row per chapter.', 'count', 'sql', 'metric_gap_chapters_no_contact', 'director', false, 'approved', 2),
  ('gap_events_no_attendance', 'Past events with no attendance', 'Events in the last 180 days with no attendance_count; one row per event.', 'count', 'sql', 'metric_gap_events_no_attendance', 'director', false, 'approved', 2),
  ('gap_grants_no_owner', 'Open grants with no owner', 'Non-example grants not awarded or declined with no owner; one row per grant.', 'count', 'sql', 'metric_gap_grants_no_owner', 'director', false, 'approved', 2)
on conflict (org_id, key) do update set
  label = excluded.label, description = excluded.description, sql_view = excluded.sql_view,
  audience = excluded.audience, public_safe = excluded.public_safe, freshness_hours = excluded.freshness_hours;

-- ── 2. Patching helper ─────────────────────────────────────────────────────
-- Columns each approval kind may change. Anything else in a patch is refused.
create or replace function public.patchable_columns(p_table text) returns text[]
language sql immutable as $$
  select case p_table
    when 'people'             then array['display_name', 'kind', 'tags', 'pipeline_stage', 'owner_id', 'last_contact_on', 'next_step', 'next_step_due', 'notes']
    when 'organizations'      then array['name', 'kind', 'website', 'tags', 'pipeline_stage', 'owner_id', 'last_contact_on', 'next_step', 'next_step_due', 'notes']
    when 'grants'             then array['stage']
    when 'metric_definitions' then array['label', 'description', 'status', 'freshness_hours', 'public_safe', 'audience']
    when 'dashboards'         then array['title', 'description', 'audience', 'spec', 'status', 'version']
    else array[]::text[]
  end;
$$;

-- Sets each patch key on one row and returns the previous values of those keys.
create or replace function public.apply_patch(p_table text, p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_allowed text[] := public.patchable_columns(p_table);
  v_row jsonb;
  v_before jsonb := '{}'::jsonb;
  k text;
begin
  if coalesce(array_length(v_allowed, 1), 0) = 0 then raise exception 'table % cannot be patched', p_table using errcode = '22023'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'nothing to change' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any(v_allowed)) then raise exception 'field % cannot be changed this way', k using errcode = '22023'; end if;
  end loop;
  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', p_table) into v_row using p_id;
  if v_row is null then raise exception 'record not found' using errcode = 'P0002'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    v_before := v_before || jsonb_build_object(k, v_row -> k);
    execute format('update public.%I t set %I = (jsonb_populate_record(null::public.%I, $1)).%I where id = $2',
                   p_table, k, p_table, k)
      using v_row || p_patch, p_id;
  end loop;
  return v_before;
end;
$$;
revoke execute on function public.apply_patch(text, uuid, jsonb) from public, anon, authenticated;

-- ── 3. Proposing changes ───────────────────────────────────────────────────
-- One waiting proposal per target for these kinds.
create unique index if not exists approvals_change_pending_uidx
  on public.approvals (kind, (target_ref ->> 'id'))
  where kind in ('record_change', 'grant_stage', 'metric', 'dashboard') and status = 'pending';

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

  insert into public.approvals (kind, target_ref, payload, diff, requested_by, requested_by_profile, reviewer_role)
  values (p_kind,
          case when v_target is null then '{}'::jsonb else jsonb_build_object('type', coalesce(v_type, v_tbl), 'id', v_target::text) end,
          p_payload || jsonb_build_object('summary', coalesce(v_summary, initcap(replace(p_kind, '_', ' ')))),
          case when v_tbl is null then jsonb_build_object('after', p_payload)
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

-- Rejecting a dashboard sends it back to draft; other kinds were never applied.
create or replace function public.approval_reject(r public.approvals) returns void
language plpgsql security definer set search_path = public as $$
begin
  if r.kind = 'dashboard' then
    update public.dashboards set status = 'draft' where id = (r.target_ref ->> 'id')::uuid and status = 'pending';
  end if;
end;
$$;
revoke execute on function public.approval_reject(public.approvals) from public, anon, authenticated;

-- ── 4. Apply / revert for the new kinds (keeps every 024 branch) ───────────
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
  raise exception 'no apply step for approval kind %', r.kind using errcode = '22023';
end;
$$;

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
  raise exception 'approval kind % cannot be reverted', r.kind using errcode = '22023';
end;
$$;

create or replace function public.decide_approval(p_id uuid, p_decision text)
returns public.approvals
language plpgsql security definer set search_path = public as $$
declare
  r        public.approvals;
  v_target uuid;
  v_page   text;
  v_key    text;
  v_content jsonb;
  v_before jsonb;
  v_had    boolean;
  v_sid    uuid;
begin
  if not public.is_director() then
    raise exception 'only a director can decide approvals' using errcode = '42501';
  end if;
  if p_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject' using errcode = '22023';
  end if;

  select * into r from public.approvals where id = p_id for update;
  if not found then raise exception 'approval not found' using errcode = 'P0002'; end if;

  if r.status <> 'pending' then
    if p_decision = 'approve' and r.status in ('approved', 'applied') then return r; end if;
    if p_decision = 'reject' and r.status = 'rejected' then return r; end if;
    raise exception 'approval is %, not pending', r.status using errcode = '22023';
  end if;
  if r.expires_at is not null and r.expires_at < now() then
    update public.approvals set status = 'expired' where id = p_id;
    raise exception 'approval expired on %', r.expires_at using errcode = '22023';
  end if;

  if r.kind in ('content_change', 'staged_update') then
    v_target := (r.target_ref ->> 'id')::uuid;
  end if;

  if p_decision = 'reject' then
    if r.kind = 'content_change' then
      update public.content_changes set status = 'rejected', approved = false where id = v_target;
    elsif r.kind = 'staged_update' then
      update public.staged_website_updates
         set status = 'edit_requested', updated_at = now() where id = v_target;
    end if;
    if r.kind not in ('site_edit', 'content_change', 'staged_update') then
      perform public.approval_reject(r);
    end if;
    update public.approvals
       set status = 'rejected', decided_by = auth.uid()::text, decided_at = now()
     where id = p_id returning * into r;
    return r;
  end if;

  if r.reviewer_role = 'sikhi' and r.sikhi_signed_off_by is null then
    raise exception 'Sikhi review sign-off is required first' using errcode = '42501';
  end if;

  if r.kind = 'site_edit' then
    v_page := r.payload ->> 'page_slug';
    v_key := r.payload ->> 'section_key';
    v_content := r.payload -> 'content';
    select content into v_before from public.site_sections
     where org_id = r.org_id and page_slug = v_page and section_key = v_key for update;
    v_had := found;
    insert into public.site_sections (org_id, page_slug, section_key, content, updated_by)
    values (r.org_id, v_page, v_key, v_content, auth.uid())
    on conflict (org_id, page_slug, section_key)
    do update set content = excluded.content, updated_by = excluded.updated_by
    returning id into v_sid;
    update public.approvals
       set status = 'applied', decided_by = auth.uid()::text, decided_at = now(),
           diff = jsonb_build_object('before', v_before, 'after', v_content, 'had_row', v_had),
           applied_ref = jsonb_build_object('table', 'site_sections', 'id', v_sid, 'applied_at', now(),
                                            'paths', public.site_section_paths(v_page))
     where id = p_id returning * into r;
  elsif r.kind not in ('content_change', 'staged_update') then
    -- Kinds added after 021 (record_merge, record_change, dashboard, ...): approval_apply()
    -- does the change and returns {diff, applied_ref}; it raises if the change cannot apply.
    v_content := public.approval_apply(r);
    update public.approvals
       set status = 'applied', decided_by = auth.uid()::text, decided_at = now(),
           diff = coalesce(v_content -> 'diff', '{}'::jsonb),
           applied_ref = coalesce(v_content -> 'applied_ref', '{}'::jsonb) || jsonb_build_object('applied_at', now())
     where id = p_id returning * into r;
  elsif r.kind = 'content_change' then
    perform public.apply_content_change(v_target);
    update public.approvals
       set decided_by = auth.uid()::text, decided_at = now(),
           applied_ref = jsonb_build_object('table', 'content_changes', 'id', v_target, 'applied_at', now())
     where id = p_id returning * into r;
  else
    -- Same effect as the Slack "Approve & Queue" button: queued, not published.
    update public.staged_website_updates
       set status = 'approved_queued', approved_by = 'portal:' || auth.uid()::text,
           approved_at = now(), updated_at = now()
     where id = v_target;
    update public.approvals
       set decided_by = auth.uid()::text, decided_at = now()
     where id = p_id returning * into r;
  end if;
  return r;
end;
$$;

-- ── 5. Alert rules ─────────────────────────────────────────────────────────
create table if not exists public.alert_rules (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 120),
  metric_key      text not null,
  dims            jsonb not null default '{}'::jsonb,
  op              text not null check (op in ('gt', 'gte', 'lt', 'lte', 'eq', 'ne')),
  threshold       numeric not null,
  message         text check (char_length(message) <= 500),   -- {label} {value} {threshold} {period}
  href            text check (href is null or href ~ '^/'),
  active          boolean not null default false,
  last_firing     boolean not null default false,
  last_value      numeric,
  last_checked_at timestamptz,
  last_fired_at   timestamptz,
  created_by      uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, name),
  foreign key (org_id, metric_key) references public.metric_definitions (org_id, key) on delete cascade
);
drop trigger if exists alert_rules_updated_at on public.alert_rules;
create trigger alert_rules_updated_at before update on public.alert_rules for each row execute function public.set_updated_at();

alter table public.alert_rules enable row level security;
drop policy if exists alert_rules_director_all on public.alert_rules;
create policy alert_rules_director_all on public.alert_rules for all using (public.is_director()) with check (public.is_director());
drop policy if exists alert_rules_staff_read on public.alert_rules;
create policy alert_rules_staff_read on public.alert_rules for select using (public.is_staff());

-- Inactive until a director turns each one on. "More than zero" needs no invented threshold.
insert into public.alert_rules (name, metric_key, op, threshold, message, href, created_by) values
  ('Grants with no owner', 'gap_grants_no_owner', 'gt', 0, '{value} open grant(s) have no owner.', '/portal/grants', null),
  ('Grant deadlines this month', 'grant_deadlines_30d', 'gt', 0, '{value} grant deadline(s) in the next 30 days.', '/portal/grants', null),
  ('Chapters with no contact', 'gap_chapters_no_contact', 'gt', 0, '{value} chapter(s) with no contact in 90 days.', '/portal/chapters', null),
  ('Events missing attendance', 'gap_events_no_attendance', 'gt', 0, '{value} past event(s) have no attendance recorded.', '/portal/command', null)
on conflict (org_id, name) do nothing;

-- Hourly at :12, after the :07 SQL refresh. Same Vault secrets as 021.
create or replace function public.invoke_usm_metrics(p_job text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if p_job is null or p_job not in ('sheets', 'alerts') then
    raise notice 'invoke_usm_metrics: unknown job %', p_job;
    return;
  end if;

  begin
    select ds.decrypted_secret into v_url
      from vault.decrypted_secrets ds where ds.name = 'project_url' limit 1;
    select ds.decrypted_secret into v_secret
      from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  exception when others then
    raise notice 'invoke_usm_metrics: cannot read Vault (%): %', sqlstate, sqlerrm;
    return;
  end;

  if coalesce(btrim(v_url), '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'invoke_usm_metrics: Vault secret project_url or cron_secret is missing; skipping %', p_job;
    return;
  end if;

  begin
    perform net.http_post(
      url                  := rtrim(btrim(v_url), '/') || '/functions/v1/usm-metrics?job=' || p_job,
      body                 := jsonb_build_object('job', p_job),
      headers              := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      timeout_milliseconds := 55000
    );
  exception when others then
    raise notice 'invoke_usm_metrics: net.http_post failed (%): %', sqlstate, sqlerrm;
    return;
  end;
end;
$$;
revoke execute on function public.invoke_usm_metrics(text) from public, anon, authenticated;

do $$
declare r record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice '025: pg_cron and/or pg_net not installed; skipping the alerts schedule.';
    return;
  end if;
  for r in select jobid from cron.job where jobname = 'usm_metrics_alerts' loop
    perform cron.unschedule(r.jobid);
  end loop;
  perform cron.schedule('usm_metrics_alerts', '12 * * * *', $cmd$select public.invoke_usm_metrics('alerts')$cmd$);
end $$;

-- ── 6. Staff-built dashboards ──────────────────────────────────────────────
drop policy if exists dashboards_staff_insert on public.dashboards;
create policy dashboards_staff_insert on public.dashboards for insert
  with check (public.is_staff() and owner_id = auth.uid() and status = 'draft' and created_by = 'human');
drop policy if exists dashboards_owner_update on public.dashboards;
create policy dashboards_owner_update on public.dashboards for update
  using (public.is_staff() and owner_id = auth.uid() and status = 'draft')
  with check (public.is_staff() and owner_id = auth.uid() and status = 'draft');
drop policy if exists dashboards_owner_delete on public.dashboards;
create policy dashboards_owner_delete on public.dashboards for delete
  using (public.is_staff() and owner_id = auth.uid() and status = 'draft');

-- ── 7. Share links ─────────────────────────────────────────────────────────
create table if not exists public.share_links (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  dashboard_id   uuid not null references public.dashboards(id) on delete cascade,
  label          text not null check (char_length(label) between 1 and 120),   -- who it is for, e.g. a funder's name
  token_hash     text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),    -- sha-256 of the token; the token is never stored
  metric_keys    text[] not null default '{}',   -- metrics shown beyond public_safe ones
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  created_by     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  view_count     int not null default 0,
  last_viewed_at timestamptz,
  check (expires_at <= created_at + interval '180 days')
);
create table if not exists public.share_link_views (
  id        bigint generated always as identity primary key,
  link_id   uuid not null references public.share_links(id) on delete cascade,
  viewed_at timestamptz not null default now()
);
create index if not exists share_link_views_link_idx on public.share_link_views (link_id, viewed_at desc);

alter table public.share_links enable row level security;
alter table public.share_link_views enable row level security;
drop policy if exists share_links_director_all on public.share_links;
create policy share_links_director_all on public.share_links for all using (public.is_director()) with check (public.is_director());
drop policy if exists share_link_views_director_read on public.share_link_views;
create policy share_link_views_director_read on public.share_link_views for select using (public.is_director());

-- Called by /share/[token] with the service role: checks the link and logs the view in one step.
create or replace function public.open_share_link(p_token_hash text)
returns table (link_id uuid, dashboard_id uuid, label text, metric_keys text[], expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare l public.share_links;
begin
  select * into l from public.share_links s
   where s.token_hash = p_token_hash and s.revoked_at is null and s.expires_at > now();
  if not found then return; end if;
  if not exists (select 1 from public.dashboards d where d.id = l.dashboard_id and d.status = 'published') then return; end if;
  update public.share_links set view_count = view_count + 1, last_viewed_at = now() where id = l.id;
  insert into public.share_link_views (link_id) values (l.id);
  return query select l.id, l.dashboard_id, l.label, l.metric_keys, l.expires_at;
end;
$$;
revoke execute on function public.open_share_link(text) from public, anon, authenticated;

select public.refresh_sql_metric_snapshots();
