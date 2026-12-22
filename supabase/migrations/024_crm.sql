-- 024: CRM. Typed records for the people and organisations USM works with, with
-- private contact details kept apart, typed links between any records, a timeline,
-- a map of where information lives, duplicate finding and merge-by-approval.
--
--   people, organizations   owner, tags, pipeline stage, last contact, next step
--   person_private          email, phone, address, guardian: directors and the record owner only
--   relationships           funder_of, member_of, contact_for, works_at, mentor_of, partner_of, about
--                           between people, organizations, grants, events, projects and chapters
--   activity (023)          notes, calls, meetings and changes per record
--   source_registry         where each kind of information lives, who owns it
--   norm_name(), find_duplicates(), request_record_merge()
--   approvals               kinds extended for this and later phases; decide_approval() and
--                           revert_approval() hand new kinds to approval_apply()/approval_revert()
--
-- Sensitivity: rows backfilled from donors are 'director' (donor identity has been
-- directors-only since 011). Everything else defaults to 'staff'.
-- donors and gifts are unchanged, so every existing read keeps working; people and
-- organizations link back through donor_id.
--
-- Safe to re-run.

-- ── 1. Helpers ─────────────────────────────────────────────────────────────
-- "The Sikh Coalition, Inc." -> "sikh coalition": lower case, punctuation and common
-- legal suffixes and a leading "the" removed. Used for duplicate finding only.
create or replace function public.norm_name(p text) returns text
language sql immutable parallel safe as $$
  select nullif(trim(regexp_replace(
           regexp_replace(
             regexp_replace(lower(coalesce(p, '')), '[^a-z0-9 ]+', ' ', 'g'),
             '\m(the|inc|llc|ltd|co|corp|corporation)\M', ' ', 'g'),
           '\s+', ' ', 'g')), '');
$$;

-- ── 2. Records ─────────────────────────────────────────────────────────────
create table if not exists public.people (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  display_name    text not null check (char_length(display_name) between 1 and 200),
  kind            text not null default 'other'
                  check (kind in ('student', 'alum', 'donor', 'mentor', 'partner_contact', 'volunteer', 'speaker', 'other')),
  tags            text[] not null default '{}',
  pipeline_stage  text check (pipeline_stage in ('prospect', 'contacted', 'in_conversation', 'committed', 'active', 'lapsed')),
  owner_id        uuid references public.profiles(id) on delete set null,
  last_contact_on date,
  next_step       text check (char_length(next_step) <= 300),
  next_step_due   date,
  notes           text,
  sensitivity     text not null default 'staff' check (sensitivity in ('staff', 'director')),
  profile_id      uuid unique references public.profiles(id) on delete set null,
  donor_id        uuid unique references public.donors(id) on delete set null,
  is_example      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.person_private (
  person_id         uuid primary key references public.people(id) on delete cascade,
  email             text,
  phone             text,
  address           text,
  guardian_name     text,
  guardian_contact  text,
  updated_at        timestamptz not null default now()
);

create table if not exists public.organizations (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 200),
  kind            text not null default 'other'
                  check (kind in ('funder', 'school', 'gurdwara', 'nonprofit', 'company', 'government', 'media', 'other')),
  website         text,
  tags            text[] not null default '{}',
  pipeline_stage  text check (pipeline_stage in ('prospect', 'contacted', 'in_conversation', 'committed', 'active', 'lapsed')),
  owner_id        uuid references public.profiles(id) on delete set null,
  last_contact_on date,
  next_step       text check (char_length(next_step) <= 300),
  next_step_due   date,
  notes           text,
  sensitivity     text not null default 'staff' check (sensitivity in ('staff', 'director')),
  donor_id        uuid unique references public.donors(id) on delete set null,
  is_example      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.grants add column if not exists organization_id uuid references public.organizations(id) on delete set null;

create index if not exists people_norm_name_idx on public.people (org_id, public.norm_name(display_name));
create index if not exists organizations_norm_name_idx on public.organizations (org_id, public.norm_name(name));
create index if not exists grants_organization_id_idx on public.grants (organization_id);

drop trigger if exists people_updated_at on public.people;
create trigger people_updated_at before update on public.people for each row execute function public.set_updated_at();
drop trigger if exists organizations_updated_at on public.organizations;
create trigger organizations_updated_at before update on public.organizations for each row execute function public.set_updated_at();
drop trigger if exists person_private_updated_at on public.person_private;
create trigger person_private_updated_at before update on public.person_private for each row execute function public.set_updated_at();

-- ── 3. Links ───────────────────────────────────────────────────────────────
create table if not exists public.relationships (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  from_type  text not null check (from_type in ('person', 'organization', 'grant', 'event', 'project', 'ssa')),
  from_id    uuid not null,
  kind       text not null check (kind in ('funder_of', 'member_of', 'contact_for', 'works_at', 'mentor_of', 'partner_of', 'about')),
  to_type    text not null check (to_type in ('person', 'organization', 'grant', 'event', 'project', 'ssa')),
  to_id      uuid not null,
  starts_on  date,
  ends_on    date,
  note       text check (char_length(note) <= 500),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, from_type, from_id, kind, to_type, to_id),
  check (not (from_type = to_type and from_id = to_id))
);
create index if not exists relationships_to_idx on public.relationships (to_type, to_id);

-- ── 4. Where information lives ─────────────────────────────────────────────
create table if not exists public.source_registry (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  topic       text not null,
  description text,
  system      text not null check (system in ('portal', 'google_sheet', 'google_drive', 'notion', 'mailchimp', 'sanity', 'slack', 'other')),
  location    text,
  owner_id    uuid references public.profiles(id) on delete set null,
  audience    text not null default 'staff' check (audience in ('director', 'staff', 'chapter')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, topic)
);
drop trigger if exists source_registry_updated_at on public.source_registry;
create trigger source_registry_updated_at before update on public.source_registry for each row execute function public.set_updated_at();

-- ── 5. Approval kinds for this and later phases ────────────────────────────
alter table public.approvals drop constraint if exists approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in (
  'site_edit', 'content_change', 'staged_update',
  'record_merge', 'record_change', 'dashboard', 'metric', 'grant_stage', 'email_draft', 'skill_change'
));

-- One waiting merge per record.
create unique index if not exists approvals_merge_pending_uidx
  on public.approvals ((target_ref ->> 'type'), (target_ref ->> 'id'))
  where kind = 'record_merge' and status = 'pending';

-- ── 6. Visibility helpers ──────────────────────────────────────────────────
create or replace function public.can_see_record(p_sensitivity text, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_director()
      or (public.is_staff() and (p_sensitivity = 'staff' or p_owner = auth.uid()));
$$;

-- Can the caller see the record a relationship or activity row points at?
create or replace function public.can_see_subject(p_type text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'person'       then exists (select 1 from public.people x where x.id = p_id and public.can_see_record(x.sensitivity, x.owner_id))
    when 'organization' then exists (select 1 from public.organizations x where x.id = p_id and public.can_see_record(x.sensitivity, x.owner_id))
    else public.is_staff()
  end;
$$;

-- ── 7. Duplicates and merging ──────────────────────────────────────────────
-- Pairs that look like the same record. Same normalised name for everyone who can see
-- both; same email (people) only for directors, because it reads person_private.
create or replace function public.find_duplicates(p_type text)
returns table (keep_id uuid, drop_id uuid, keep_name text, drop_name text, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_type = 'person' then
    return query
      select a.id, b.id, a.display_name, b.display_name, 'same name'::text
        from public.people a join public.people b
          on a.org_id = b.org_id and a.id < b.id and public.norm_name(a.display_name) = public.norm_name(b.display_name)
       where public.can_see_record(a.sensitivity, a.owner_id) and public.can_see_record(b.sensitivity, b.owner_id)
      union
      select a.id, b.id, a.display_name, b.display_name, 'same email'::text
        from public.people a
        join public.person_private pa on pa.person_id = a.id
        join public.person_private pb on lower(trim(pb.email)) = lower(trim(pa.email)) and pb.person_id <> a.id
        join public.people b on b.id = pb.person_id and a.org_id = b.org_id and a.id < b.id
       where public.is_director() and coalesce(trim(pa.email), '') <> '';
  elsif p_type = 'organization' then
    return query
      select a.id, b.id, a.name, b.name, 'same name'::text
        from public.organizations a join public.organizations b
          on a.org_id = b.org_id and a.id < b.id and public.norm_name(a.name) = public.norm_name(b.name)
       where public.can_see_record(a.sensitivity, a.owner_id) and public.can_see_record(b.sensitivity, b.owner_id)
      union
      select a.id, b.id, a.name, b.name, 'same website'::text
        from public.organizations a join public.organizations b
          on a.org_id = b.org_id and a.id < b.id
         and regexp_replace(lower(a.website), '^(https?://)?(www\.)?([^/]+).*$', '\3')
           = regexp_replace(lower(b.website), '^(https?://)?(www\.)?([^/]+).*$', '\3')
       where coalesce(a.website, '') <> '' and coalesce(b.website, '') <> ''
         and public.can_see_record(a.sensitivity, a.owner_id) and public.can_see_record(b.sensitivity, b.owner_id);
  else
    raise exception 'type must be person or organization' using errcode = '22023';
  end if;
end;
$$;

-- Staff propose a merge; a director approves it in the review queue.
create or replace function public.request_record_merge(p_type text, p_keep uuid, p_drop uuid, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_keep text;
  v_drop text;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_keep = p_drop then raise exception 'pick two different records' using errcode = '22023'; end if;
  if p_type = 'person' then
    select display_name into v_keep from public.people where id = p_keep and public.can_see_record(sensitivity, owner_id);
    select display_name into v_drop from public.people where id = p_drop and public.can_see_record(sensitivity, owner_id);
  elsif p_type = 'organization' then
    select name into v_keep from public.organizations where id = p_keep and public.can_see_record(sensitivity, owner_id);
    select name into v_drop from public.organizations where id = p_drop and public.can_see_record(sensitivity, owner_id);
  else
    raise exception 'type must be person or organization' using errcode = '22023';
  end if;
  if v_keep is null or v_drop is null then raise exception 'record not found' using errcode = 'P0002'; end if;

  insert into public.approvals (kind, target_ref, payload, requested_by, requested_by_profile)
  values ('record_merge',
          jsonb_build_object('type', p_type, 'id', p_drop::text, 'keep', p_keep),
          jsonb_build_object('type', p_type, 'keep', p_keep, 'drop', p_drop, 'keep_name', v_keep, 'drop_name', v_drop,
                             'reason', p_reason, 'summary', format('Merge "%s" into "%s"', v_drop, v_keep)),
          auth.uid()::text, auth.uid())
  on conflict do nothing
  returning id into v_id;
  if v_id is null then raise exception 'a merge for this record is already waiting' using errcode = '23505'; end if;
  return v_id;
end;
$$;

-- Applies approval kinds added after 021. Later migrations replace this function and keep
-- every branch here. Returns {diff, applied_ref}; raises when the change cannot apply.
create or replace function public.approval_apply(r public.approvals) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_type text := r.payload ->> 'type';
  v_keep uuid := (r.payload ->> 'keep')::uuid;
  v_drop uuid := (r.payload ->> 'drop')::uuid;
  v_row jsonb; v_priv jsonb; v_keep_before jsonb;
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
  raise exception 'approval kind % cannot be reverted', r.kind using errcode = '22023';
end;
$$;

-- decide_approval / revert_approval from 021, with new kinds handed to the functions above.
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
    -- Kinds added after 021 have nothing to undo on reject: the change was never applied.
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

create or replace function public.revert_approval(p_id uuid)
returns public.approvals
language plpgsql security definer set search_path = public as $$
declare r public.approvals;
begin
  if not public.is_director() then
    raise exception 'only a director can revert approvals' using errcode = '42501';
  end if;
  select * into r from public.approvals where id = p_id for update;
  if not found then raise exception 'approval not found' using errcode = 'P0002'; end if;
  if r.status <> 'applied' then
    raise exception 'only applied approvals can be reverted' using errcode = '22023';
  end if;

  if r.kind = 'site_edit' then
    if coalesce((r.diff ->> 'had_row')::boolean, false) then
      update public.site_sections
         set content = r.diff -> 'before', updated_by = auth.uid()
       where org_id = r.org_id and page_slug = r.payload ->> 'page_slug' and section_key = r.payload ->> 'section_key';
    else
      delete from public.site_sections
       where org_id = r.org_id and page_slug = r.payload ->> 'page_slug' and section_key = r.payload ->> 'section_key';
    end if;
  elsif r.kind = 'content_change' then
    perform public.revert_content_change((r.target_ref ->> 'id')::uuid);
  elsif r.kind <> 'staged_update' then
    perform public.approval_revert(r);
  else
    raise exception 'staged updates are reverted by publishing a corrected update' using errcode = '22023';
  end if;

  update public.approvals
     set status = 'reverted',
         applied_ref = coalesce(applied_ref, '{}'::jsonb)
                       || jsonb_build_object('reverted_at', now(), 'reverted_by', auth.uid())
   where id = p_id returning * into r;
  return r;
end;
$$;

-- ── 8. RLS ─────────────────────────────────────────────────────────────────
alter table public.people          enable row level security;
alter table public.person_private  enable row level security;
alter table public.organizations   enable row level security;
alter table public.relationships   enable row level security;
alter table public.source_registry enable row level security;

drop policy if exists people_read on public.people;
create policy people_read on public.people for select using (public.can_see_record(sensitivity, owner_id));
drop policy if exists people_staff_insert on public.people;
create policy people_staff_insert on public.people for insert
  with check (public.is_staff() and (sensitivity = 'staff' or public.is_director()));
drop policy if exists people_update on public.people;
create policy people_update on public.people for update
  using (public.is_director() or (public.is_staff() and sensitivity = 'staff'))
  with check (public.is_director() or (public.is_staff() and sensitivity = 'staff'));
drop policy if exists people_director_delete on public.people;
create policy people_director_delete on public.people for delete using (public.is_director());

-- Private contact fields: directors and the record's owner, nobody else.
drop policy if exists person_private_rw on public.person_private;
create policy person_private_rw on public.person_private for all
  using (public.is_director() or exists (select 1 from public.people p where p.id = person_id and p.owner_id = auth.uid() and public.is_staff()))
  with check (public.is_director() or exists (select 1 from public.people p where p.id = person_id and p.owner_id = auth.uid() and public.is_staff()));

drop policy if exists organizations_read on public.organizations;
create policy organizations_read on public.organizations for select using (public.can_see_record(sensitivity, owner_id));
drop policy if exists organizations_staff_insert on public.organizations;
create policy organizations_staff_insert on public.organizations for insert
  with check (public.is_staff() and (sensitivity = 'staff' or public.is_director()));
drop policy if exists organizations_update on public.organizations;
create policy organizations_update on public.organizations for update
  using (public.is_director() or (public.is_staff() and sensitivity = 'staff'))
  with check (public.is_director() or (public.is_staff() and sensitivity = 'staff'));
drop policy if exists organizations_director_delete on public.organizations;
create policy organizations_director_delete on public.organizations for delete using (public.is_director());

drop policy if exists relationships_read on public.relationships;
create policy relationships_read on public.relationships for select
  using (public.is_staff() and public.can_see_subject(from_type, from_id) and public.can_see_subject(to_type, to_id));
drop policy if exists relationships_staff_insert on public.relationships;
create policy relationships_staff_insert on public.relationships for insert
  with check (public.is_staff() and public.can_see_subject(from_type, from_id) and public.can_see_subject(to_type, to_id));
drop policy if exists relationships_staff_delete on public.relationships;
create policy relationships_staff_delete on public.relationships for delete
  using (public.is_director() or created_by = auth.uid());

drop policy if exists source_registry_director_all on public.source_registry;
create policy source_registry_director_all on public.source_registry for all using (public.is_director()) with check (public.is_director());
drop policy if exists source_registry_read on public.source_registry;
create policy source_registry_read on public.source_registry for select using (
  public.is_director()
  or (public.is_staff() and audience in ('staff', 'chapter'))
  or (public.my_role() = 'ssa_leader' and audience = 'chapter')
);

-- Activity about director-only records stays with directors (tightens 023).
drop policy if exists activity_staff_read on public.activity;
create policy activity_staff_read on public.activity for select
  using (public.is_staff() and (subject_type not in ('person', 'organization') or public.can_see_subject(subject_type, subject_id)));

revoke execute on function public.find_duplicates(text) from public, anon;
grant execute on function public.find_duplicates(text) to authenticated;
revoke execute on function public.request_record_merge(text, uuid, uuid, text) from public, anon;
grant execute on function public.request_record_merge(text, uuid, uuid, text) to authenticated;
revoke execute on function public.approval_apply(public.approvals) from public, anon, authenticated;
revoke execute on function public.approval_revert(public.approvals) from public, anon, authenticated;

-- ── 9. Backfill (idempotent; safe to call again after importing donors or grants) ──
create or replace function public.crm_backfill() returns void
language plpgsql security definer set search_path = public as $fn$
begin
  -- Funders named on grants become organizations (staff-visible, like grants).
  insert into public.organizations (name, kind)
  select distinct on (public.norm_name(g.funder)) trim(g.funder), 'funder'
    from public.grants g
   where not g.is_example and not coalesce(g.is_placeholder, false) and public.norm_name(g.funder) is not null
     and not exists (select 1 from public.organizations o where public.norm_name(o.name) = public.norm_name(g.funder))
   order by public.norm_name(g.funder), g.created_at;

  update public.grants g set organization_id = o.id
    from public.organizations o
   where g.organization_id is null and public.norm_name(o.name) = public.norm_name(g.funder) and not g.is_example;

  insert into public.relationships (from_type, from_id, kind, to_type, to_id, created_by)
  select 'organization', g.organization_id, 'funder_of', 'grant', g.id, null
    from public.grants g where g.organization_id is not null
  on conflict do nothing;

  -- Organisational donors link to (or become) organizations; director-only when new.
  update public.organizations o set donor_id = d.id
    from public.donors d
   where o.donor_id is null and d.donor_type in ('foundation', 'corporate') and not d.is_example
     and public.norm_name(o.name) = public.norm_name(d.display_name)
     and not exists (select 1 from public.organizations x where x.donor_id = d.id);
  insert into public.organizations (name, kind, sensitivity, donor_id, notes)
  select d.display_name, case d.donor_type when 'corporate' then 'company' else 'funder' end, 'director', d.id, d.notes
    from public.donors d
   where d.donor_type in ('foundation', 'corporate') and not d.is_example
     and not exists (select 1 from public.organizations o where o.donor_id = d.id);

  -- Individual donors become director-only people; their contact details go to person_private.
  insert into public.people (display_name, kind, sensitivity, donor_id, notes)
  select d.display_name, 'donor', 'director', d.id, d.notes
    from public.donors d
   where d.donor_type in ('individual', 'other') and not d.is_example
     and not exists (select 1 from public.people p where p.donor_id = d.id);
  insert into public.person_private (person_id, email, phone)
  select p.id, d.email, d.phone
    from public.people p join public.donors d on d.id = p.donor_id
   where (d.email is not null or d.phone is not null)
  on conflict (person_id) do nothing;
end;
$fn$;
revoke execute on function public.crm_backfill() from public, anon, authenticated;
select public.crm_backfill();

-- Where things live. Owners are left empty for a director to fill in.
insert into public.source_registry (topic, description, system, location, audience) values
  ('Grants pipeline', 'Every grant, its stage, deadline and owner.', 'portal', '/portal/grants', 'staff'),
  ('Projects and tasks', 'Work across USM and the chapters, including playbook projects.', 'portal', '/portal/projects', 'staff'),
  ('People and organizations', 'Funders, partners, mentors, speakers and other contacts.', 'portal', '/portal/people', 'staff'),
  ('Donors and gifts', 'Gift history. Directors only.', 'portal', '/portal/people?kind=donor', 'director'),
  ('Chapters', 'The SSA network: who is current, leaders, health score.', 'portal', '/portal/chapters', 'staff'),
  ('Events calendar', 'USM and chapter events; chapter events are submitted in the chapter portal.', 'portal', '/events', 'chapter'),
  ('Chapter help requests', 'Requests from chapters for speakers, funding and resources.', 'portal', '/portal/help', 'staff'),
  ('Approvals', 'Website edits, staged updates and record merges waiting for a decision.', 'portal', '/portal/review', 'staff'),
  ('Second Brain', 'Docs and notes the Slack bot searches; ask @USM Second Brain.', 'slack', null, 'staff')
on conflict (org_id, topic) do nothing;

insert into public.source_registry (topic, description, system, location, audience)
select s.name, s.hint, case s.kind when 'sheet' then 'google_sheet' else 'notion' end,
       case s.kind when 'sheet' then 'https://docs.google.com/spreadsheets/d/' || s.external_id else null end, 'staff'
  from public.org_sources s
on conflict (org_id, topic) do nothing;
