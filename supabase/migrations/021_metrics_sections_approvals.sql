-- ============================================================================
-- 021: Stage 1 foundations.
--
--   1. orgs / org_sources        sources (Google Sheets, Notion) as data, not constants
--   2. metric_definitions        one definition per number
--      metric_snapshots          the values every dashboard and digest reads
--      public_metrics (view)     the only metrics anon can read: approved,
--                                public_safe, counts under 5 suppressed
--   3. sync_runs                 one row per Sheet sync / validation run
--   4. site_sections             editable website blocks (/about, homepage)
--   5. approvals                 ONE queue: site_edit (native), content_change
--                                and staged_update (mirrored from their tables)
--      approval_reviewers        named Sikhi reviewers
--
-- Every new table carries org_id (default: USM) so a second organisation is an
-- import, not a fork. Nothing here changes content_changes, staged_website_updates,
-- page_sections or the 014 apply/revert functions; the old queues keep working
-- and are mirrored into approvals by triggers.
--
-- Deploy: apply this migration, then deploy usm-metrics (see supabase/README.md).
-- Safe to re-run.
-- ============================================================================

-- ── 1. Organisations and sources ───────────────────────────────────────────
create table if not exists public.orgs (
  id         uuid primary key,
  slug       text not null unique,
  name       text not null,
  created_at timestamptz not null default now()
);

insert into public.orgs (id, slug, name)
values ('00000000-0000-4000-8000-000000000001', 'usm', 'United Sikh Movement')
on conflict (id) do nothing;

create or replace function public.usm_org_id() returns uuid
language sql immutable as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;

create table if not exists public.org_sources (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  key         text not null check (key ~ '^[a-z0-9_]+$'),
  kind        text not null check (kind in ('sheet', 'notion')),
  external_id text not null,
  name        text not null,
  hint        text,
  config      jsonb not null default '{}'::jsonb,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, key)
);

-- Sheet configs. "layout":"header_row" maps headers by alias (case and spacing
-- ignored); "positional" maps fixed columns (the SSA NETWORK form-response tabs
-- have no header row). "required" columns must exist in the header; "identity"
-- marks the cell that makes a row a data row; "numeric" cells must parse as numbers.
insert into public.org_sources (key, kind, external_id, name, hint, config) values
  ('usm_events', 'sheet', '1YkbGvXgZgXTT9OwzU9jsypGNlW6WtOfayVjy0e2LNLA', 'USM Events',
   'event list, dates, attendance / student counts per event',
   $cfg${
     "layout": "header_row",
     "tab_rule": "current_year",
     "columns": {
       "date": ["event dates", "event date", "dates", "date"],
       "event": ["event name", "event"],
       "attendance": ["attendance"],
       "ssas": ["# of ssas", "# ssas", "ssas"],
       "speakers": ["speakers"]
     },
     "required": ["date", "event", "attendance"],
     "identity": "event",
     "numeric": ["attendance", "ssas", "speakers"]
   }$cfg$::jsonb),
  ('ssa_network_yoy', 'sheet', '1-88uoz4DSnSozwQzTXimEx4yexeoL8VZALJP7Rng3EQ', 'SSA NETWORK YoY',
   'campus SSA network, year-over-year chapter and member counts',
   $cfg${
     "layout": "positional",
     "tab_rule": "latest_year",
     "columns": { "timestamp": "A", "ssa_name": "B", "school": "C" },
     "required_any": ["school", "ssa_name"],
     "dates": ["timestamp"]
   }$cfg$::jsonb),
  ('notion_grants', 'notion', '438ba3cd3947818497ac000bb112dd76', 'Grants',
   'Notion Grants data source, synced into public.grants', '{}'::jsonb)
on conflict (org_id, key) do nothing;

-- ── 2. Metrics ─────────────────────────────────────────────────────────────
create table if not exists public.metric_definitions (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  key             text not null check (key ~ '^[a-z0-9_]+$'),
  label           text not null,
  description     text,
  unit            text not null default 'count',
  source_kind     text not null check (source_kind in ('sql', 'sheet')),
  sql_view        text,
  source_key      text,
  grain           text not null default 'all',
  audience        text not null default 'director' check (audience in ('director', 'ssa', 'volunteer', 'public')),
  public_safe     boolean not null default false,
  status          text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  freshness_hours int not null default 24 check (freshness_hours > 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, key),
  check (source_kind <> 'sql' or sql_view ~ '^metric_[a-z0-9_]+$'),
  check (source_kind <> 'sheet' or source_key is not null)
);

create table if not exists public.metric_snapshots (
  id          bigint generated always as identity primary key,
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  metric_key  text not null,
  period      text not null default 'all',
  dims        jsonb not null default '{}'::jsonb,
  value       numeric,            -- null = unavailable (never a silent 0)
  computed_at timestamptz not null default now(),
  source_ref  jsonb not null default '{}'::jsonb,
  run_id      uuid,
  constraint metric_snapshots_unique unique (org_id, metric_key, period, dims),
  foreign key (org_id, metric_key) references public.metric_definitions (org_id, key) on delete cascade
);
create index if not exists metric_snapshots_key_idx on public.metric_snapshots (metric_key, computed_at desc);

-- ── 3. Sync runs ───────────────────────────────────────────────────────────
create table if not exists public.sync_runs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  source_key  text not null,
  status      text not null check (status in ('ok', 'warn', 'error')),
  rows_synced int not null default 0,
  errors      jsonb not null default '[]'::jsonb,   -- [{tab,row,column,problem}]; never cell values
  issues_hash text,
  alerted     boolean not null default false,
  detail      jsonb not null default '{}'::jsonb,
  ran_at      timestamptz not null default now()
);
create index if not exists sync_runs_source_idx on public.sync_runs (source_key, ran_at desc);

-- ── 4. Site sections ───────────────────────────────────────────────────────
-- Editable website blocks. page_sections (011) is a different, older table
-- (heading/body per slug) and is left as it is. Seeds below are copied verbatim
-- from the code (src/lib/site-section-defaults.json; a test keeps them equal).
create table if not exists public.site_sections (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  page_slug   text not null check (page_slug ~ '^[a-z0-9-]+$'),
  section_key text not null check (section_key ~ '^[a-z0-9_]+$'),
  content     jsonb not null,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (org_id, page_slug, section_key)
);

insert into public.site_sections (page_slug, section_key, content) values
  ('about', 'timeline', $about_timeline$[
      { "when": "2014", "what": "Founded by students bringing Southern California SSAs together." },
      { "when": "2019", "what": "Incorporated as United Sikh Movement." },
      { "when": "Jan 2026", "what": "13Hacks, the first Sikh hackathon in America, at UC Berkeley: 91 attendees and 26 mentors." },
      { "when": "Today", "what": "40+ SSAs in the network." }
    ]$about_timeline$::jsonb),
  ('about', 'four_s', $about_four_s$[
      { "s": "Simran", "body": "Keeping Maharaj at the center. Prayer and reflection are what everything else stands on — the part that steadies you when the semester does not." },
      { "s": "Seva", "body": "Service without a scoreboard, from langar on your campus to work on the ground in Punjab. The work is the worship." },
      { "s": "Sangat", "body": "A community that holds you. You should not have to build it by yourself — so we built it together, and there is already a seat for you." },
      { "s": "Academics", "body": "Ambition rooted in identity. Mentorship, LSAT prep, hackathons, and career guidance — because chasing excellence is its own kind of seva." }
    ]$about_four_s$::jsonb),
  ('about', 'mission', $about_mission${
      "text": "We are here so no Sikh student has to pick between going far and staying rooted. Through Gurmat-grounded leadership, mentorship from Sikhs who have walked it, and programming built around what students actually need, we are helping a generation carry their Sikhi into every room they walk into."
    }$about_mission$::jsonb),
  ('home', 'stats', $home_stats$[
      { "value": "40+", "label": "SSAs in the network" },
      { "value": "120+", "label": "Student leaders trained" },
      { "value": "1,778", "label": "Event attendees, Fall 2025 and Spring 2026" },
      { "value": "501(c)(3)", "label": "Fiscal sponsor for campus SSAs" }
    ]$home_stats$::jsonb),
  ('home', 'highlights', $home_highlights$[
      { "value": "81%", "label": "Very Satisfied at the 2026 Inter-SSA Conference at USC", "source": "27 responses · Nov 2026" },
      { "value": "9.7/10", "label": "Fall 2025 Leadership Retreat rating", "source": "9 responses · Sep 2025" },
      { "value": "4.73/5", "label": "How 13Hacks 2026 hackers rated the weekend", "source": "12 responses · Sep–Oct 2026" }
    ]$home_highlights$::jsonb),
  ('home', 'pillars', $home_pillars$[
      { "name": "Sikhi development", "line": "Stay rooted while you grow.", "body": "Camp Kudrat, Gurbani workshops and study circles.", "proof": "100%", "proofNote": "of Camp Kudrat 2025 campers would recommend it · 31 responses" },
      { "name": "Professional development", "line": "Learn from Sikhs who made it.", "body": "13Hacks, Safal Summit, LSAT Prep and case competitions.", "proof": "34", "proofNote": "LSAT Prep sign-ups from 30 schools in 2026" },
      { "name": "SSA collective", "line": "40+ SSAs. One sangat.", "body": "Retreats, conferences and chapter support.", "proof": "9 of 9", "proofNote": "Fall 2025 retreat leaders left more confident leading their SSA" }
    ]$home_pillars$::jsonb)
on conflict (org_id, page_slug, section_key) do nothing;

-- ── 5. Approvals ───────────────────────────────────────────────────────────
create table if not exists public.approvals (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  kind                 text not null check (kind in ('site_edit', 'content_change', 'staged_update')),
  target_ref           jsonb not null default '{}'::jsonb,
  payload              jsonb not null default '{}'::jsonb,
  diff                 jsonb not null default '{}'::jsonb,   -- {before, after}
  requested_by         text,                                  -- profile uuid, 'slack:U…' or free text
  requested_by_profile uuid references public.profiles(id) on delete set null,
  reviewer_role        text not null default 'director' check (reviewer_role in ('director', 'sikhi')),
  sikhi_signed_off_by  uuid references public.profiles(id) on delete set null,
  sikhi_signed_off_at  timestamptz,
  status               text not null default 'pending'
                       check (status in ('pending', 'approved', 'rejected', 'applied', 'reverted', 'expired')),
  decided_by           text,
  decided_at           timestamptz,
  applied_ref          jsonb,
  expires_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists approvals_status_idx on public.approvals (status, created_at desc);
-- One mirror row per source row.
create unique index if not exists approvals_source_uidx
  on public.approvals (kind, (target_ref ->> 'id'))
  where kind in ('content_change', 'staged_update');

create table if not exists public.approval_reviewers (
  org_id     uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role       text not null check (role in ('sikhi')),
  created_at timestamptz not null default now(),
  primary key (org_id, profile_id, role)
);

do $$
declare t text;
begin
  foreach t in array array['org_sources', 'metric_definitions', 'site_sections', 'approvals'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end $$;

-- Gurbani / Sikhi content needs a named Sikhi reviewer before it goes live.
-- Deliberately narrow (the word "Sikh" alone is on most pages); Gurmukhi script always counts.
create or replace function public.needs_sikhi_review(p_text text) returns boolean
language sql immutable as $$
  select coalesce(p_text, '') ~* '(gurbani|gurmat|maharaj|shabad|hukamnama|ardas|guru granth|japji|nitnem|kirtan|akhand paath|sehaj paath)'
      or coalesce(p_text, '') ~ '[\u0A00-\u0A7F]'
$$;

-- ── 5a. Mirror the two existing queues into approvals ──────────────────────
create or replace function public.approval_status_for_content_change(p_status text, p_approved boolean)
returns text language sql immutable as $$
  select coalesce(p_status, case when p_approved is true then 'approved' when p_approved is false then 'rejected' else 'pending' end)
$$;

create or replace function public.approval_status_for_staged(p_status text)
returns text language sql immutable as $$
  select case p_status
    when 'approved_queued' then 'approved'
    when 'published' then 'applied'
    when 'edit_requested' then 'rejected'
    else 'pending' end
$$;

create or replace function public.mirror_content_change_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_example then return new; end if;
  insert into public.approvals as a
    (kind, target_ref, payload, diff, requested_by, requested_by_profile, reviewer_role,
     status, decided_by, decided_at, created_at)
  values (
    'content_change',
    jsonb_build_object('table', 'content_changes', 'id', new.id::text),
    jsonb_build_object('table_name', new.table_name, 'row_id', new.row_id, 'field_name', new.field_name, 'source', new.source),
    jsonb_build_object('before', new.before_json, 'after', new.after_json),
    new.changed_by::text, new.changed_by,
    case when public.needs_sikhi_review(new.after_json::text) then 'sikhi' else 'director' end,
    public.approval_status_for_content_change(new.status, new.approved),
    new.approved_by::text, new.approved_at, new.created_at)
  on conflict (kind, (target_ref ->> 'id')) where kind in ('content_change', 'staged_update')
  do update set
    payload       = excluded.payload,
    diff          = excluded.diff,
    status        = excluded.status,
    decided_by    = coalesce(a.decided_by, excluded.decided_by),
    decided_at    = coalesce(excluded.decided_at, a.decided_at),
    reviewer_role = case when a.reviewer_role = 'sikhi' then 'sikhi' else excluded.reviewer_role end;
  return new;
end;
$$;

drop trigger if exists content_changes_mirror_approval on public.content_changes;
create trigger content_changes_mirror_approval
  after insert or update on public.content_changes
  for each row execute function public.mirror_content_change_approval();

create or replace function public.mirror_staged_update_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.approvals as a
    (kind, target_ref, payload, diff, requested_by, reviewer_role, status, decided_by, decided_at, created_at)
  values (
    'staged_update',
    jsonb_build_object('table', 'staged_website_updates', 'id', new.id::text),
    jsonb_build_object('page', new.page, 'section', new.section, 'summary', new.summary,
                       'target_table', new.target_table, 'target_slug', new.target_slug),
    jsonb_build_object('before', new.current_copy, 'after', new.proposed_copy),
    new.requested_by,
    case when coalesce(new.review_flags::text, '') ~* 'sikhi'
           or public.needs_sikhi_review(new.proposed_copy) then 'sikhi' else 'director' end,
    public.approval_status_for_staged(new.status),
    new.approved_by, new.approved_at, new.created_at)
  on conflict (kind, (target_ref ->> 'id')) where kind in ('content_change', 'staged_update')
  do update set
    payload       = excluded.payload,
    diff          = excluded.diff,
    status        = excluded.status,
    decided_by    = coalesce(excluded.decided_by, a.decided_by),
    decided_at    = coalesce(excluded.decided_at, a.decided_at),
    reviewer_role = case when a.reviewer_role = 'sikhi' then 'sikhi' else excluded.reviewer_role end;
  return new;
end;
$$;

drop trigger if exists staged_website_updates_mirror_approval on public.staged_website_updates;
create trigger staged_website_updates_mirror_approval
  after insert or update on public.staged_website_updates
  for each row execute function public.mirror_staged_update_approval();

-- Sikhi gate on the two live-change paths. Approving or queuing in Slack is
-- unchanged; only the step that changes the site checks for sign-off.
create or replace function public.sikhi_gate_blocks(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.approvals a
     where a.kind = p_kind and a.target_ref ->> 'id' = p_id::text
       and a.reviewer_role = 'sikhi' and a.sikhi_signed_off_by is null)
$$;

create or replace function public.content_changes_sikhi_gate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'applied' and old.status is distinct from 'applied'
     and public.sikhi_gate_blocks('content_change', new.id) then
    raise exception 'Sikhi review sign-off is required before this change goes live' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists content_changes_sikhi_gate on public.content_changes;
create trigger content_changes_sikhi_gate
  before update on public.content_changes
  for each row execute function public.content_changes_sikhi_gate();

create or replace function public.staged_updates_sikhi_gate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and old.status is distinct from 'published'
     and public.sikhi_gate_blocks('staged_update', new.id) then
    raise exception 'Sikhi review sign-off is required before this update is published' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists staged_website_updates_sikhi_gate on public.staged_website_updates;
create trigger staged_website_updates_sikhi_gate
  before update on public.staged_website_updates
  for each row execute function public.staged_updates_sikhi_gate();

-- Backfill: every open item from the old queues appears in the new one once,
-- plus applied content changes so they can still be reverted from the queue.
update public.content_changes set id = id
 where not is_example and coalesce(status, 'pending') in ('pending', 'applied');
update public.staged_website_updates set id = id
 where status in ('pending_approval', 'approved_queued');

-- ── 5b. Acting on approvals ────────────────────────────────────────────────
create or replace function public.site_section_paths(p_page_slug text) returns jsonb
language sql immutable as $$
  select case p_page_slug when 'home' then '["/"]'::jsonb else jsonb_build_array('/' || p_page_slug) end
$$;

create or replace function public.request_site_edit(
  p_page_slug text, p_section_key text, p_content jsonb, p_sikhi boolean default false)
returns public.approvals
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
  r public.approvals;
begin
  if not public.is_staff() then
    raise exception 'only USM staff can propose site edits' using errcode = '42501';
  end if;
  if p_page_slug !~ '^[a-z0-9-]+$' or p_section_key !~ '^[a-z0-9_]+$' then
    raise exception 'invalid page or section key' using errcode = '22023';
  end if;
  if p_content is null or jsonb_typeof(p_content) not in ('object', 'array') then
    raise exception 'content must be a JSON object or array' using errcode = '22023';
  end if;

  select content into v_before from public.site_sections
   where org_id = public.usm_org_id() and page_slug = p_page_slug and section_key = p_section_key;

  insert into public.approvals
    (kind, target_ref, payload, diff, requested_by, requested_by_profile, reviewer_role, expires_at)
  values (
    'site_edit',
    jsonb_build_object('table', 'site_sections', 'page_slug', p_page_slug, 'section_key', p_section_key),
    jsonb_build_object('page_slug', p_page_slug, 'section_key', p_section_key, 'content', p_content),
    jsonb_build_object('before', v_before, 'after', p_content),
    auth.uid()::text, auth.uid(),
    case when p_sikhi or public.needs_sikhi_review(p_content::text) then 'sikhi' else 'director' end,
    now() + interval '30 days')
  returning * into r;
  return r;
end;
$$;

create or replace function public.sikhi_signoff(p_id uuid)
returns public.approvals
language plpgsql security definer set search_path = public as $$
declare r public.approvals;
begin
  select * into r from public.approvals where id = p_id for update;
  if not found then raise exception 'approval not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.approval_reviewers
                  where org_id = r.org_id and profile_id = auth.uid() and role = 'sikhi') then
    raise exception 'only a named Sikhi reviewer can sign off' using errcode = '42501';
  end if;
  -- 'approved' covers a Slack-queued staged update: the director said yes, the
  -- gate still holds the live change until a reviewer signs off.
  if r.status not in ('pending', 'approved') then
    raise exception 'approval is %, not waiting for review', r.status using errcode = '22023';
  end if;
  update public.approvals
     set sikhi_signed_off_by = auth.uid(), sikhi_signed_off_at = now()
   where id = p_id returning * into r;
  return r;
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

-- ── 6. Metric views (copied verbatim from metrics/sql/*.sql) ───────────────
create or replace view public.metric_grants_by_stage as
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants') as source_ref
    from public.grants where not is_example
  union all
  select 'all', jsonb_build_object('stage', stage), count(*)::numeric,
         jsonb_build_object('table', 'grants')
    from public.grants where not is_example
   group by stage;

create or replace view public.metric_grant_dollars_awarded as
  select 'all'::text as period, '{}'::jsonb as dims,
         coalesce(sum(amount), 0)::numeric as value,
         jsonb_build_object('table', 'grants', 'stages', jsonb_build_array('awarded', 'reporting_due'),
                            'grants_without_amount', count(*) filter (where amount is null)) as source_ref
    from public.grants
   where not is_example and stage in ('awarded', 'reporting_due');

create or replace view public.metric_grant_deadlines_30d as
  select 'next-30d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants', 'from', current_date, 'to', current_date + 30) as source_ref
    from public.grants
   where not is_example
     and deadline between current_date and current_date + 30
     and stage not in ('submitted', 'awarded', 'declined', 'reporting_due');

create or replace view public.metric_open_form_submissions as
  with forms as (
    select 'support_requests'::text as form, count(*) as n from public.support_requests where status = 'new'
    union all select 'ssa_applications', count(*) from public.ssa_applications where status = 'new'
    union all select 'network_signups', count(*) from public.network_signups where status = 'new'
    union all select 'program_interest', count(*) from public.program_interest where status = 'new'
    union all select 'affiliation_requests', count(*) from public.affiliation_requests where status = 'pending'
  )
  select 'all'::text as period, '{}'::jsonb as dims, sum(n)::numeric as value,
         jsonb_build_object('tables', jsonb_agg(form)) as source_ref
    from forms
  union all
  select 'all', jsonb_build_object('form', form), n::numeric, jsonb_build_object('table', form)
    from forms;

create or replace view public.metric_approvals_waiting as
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'approvals') as source_ref
    from public.approvals where status = 'pending'
  union all
  select 'all', jsonb_build_object('kind', kind), count(*)::numeric, jsonb_build_object('table', 'approvals')
    from public.approvals where status = 'pending'
   group by kind;

-- Whole-list segments only (no tag). sum() of no rows is null, which shows as
-- "unavailable" rather than a misleading 0 until the Mailchimp sync fills it.
create or replace view public.metric_mailchimp_list_size as
  select 'all'::text as period, '{}'::jsonb as dims, sum(subscriber_count)::numeric as value,
         jsonb_build_object('table', 'email_list_segments',
                            'lists', count(distinct mailchimp_list_id)) as source_ref
    from public.email_list_segments
   where mailchimp_list_id is not null and mailchimp_tag is null and not is_example;

insert into public.metric_definitions
  (key, label, description, unit, source_kind, sql_view, source_key, audience, public_safe, status, freshness_hours)
values
  ('grants_by_stage', 'Grants by stage', 'Non-example grants, total and per stage.', 'count', 'sql', 'metric_grants_by_stage', null, 'director', false, 'approved', 2),
  ('grant_dollars_awarded', 'Grant dollars awarded', 'Sum of amount for grants in awarded or reporting_due.', 'usd', 'sql', 'metric_grant_dollars_awarded', null, 'director', false, 'approved', 2),
  ('grant_deadlines_30d', 'Grant deadlines in the next 30 days', 'Open grants (not submitted or decided) with a deadline in the next 30 days.', 'count', 'sql', 'metric_grant_deadlines_30d', null, 'director', false, 'approved', 2),
  ('open_form_submissions', 'Open form submissions', 'Rows still new (pending for affiliation requests), total and per form.', 'count', 'sql', 'metric_open_form_submissions', null, 'director', false, 'approved', 2),
  ('approvals_waiting', 'Approvals waiting', 'Pending rows in the unified approvals queue, total and per kind.', 'count', 'sql', 'metric_approvals_waiting', null, 'director', false, 'approved', 2),
  ('mailchimp_list_size', 'Mailchimp list size', 'Cached subscriber_count of whole-list segments; unavailable until the Mailchimp sync fills it.', 'count', 'sql', 'metric_mailchimp_list_size', null, 'director', false, 'approved', 26),
  ('students_reached', 'Students reached at USM events', 'Sum of Attendance in the USM Events sheet, per term, school year and calendar year.', 'people', 'sheet', null, 'usm_events', 'public', true, 'approved', 26),
  ('events_this_term', 'Events this term', 'Event rows in the USM Events sheet, per term.', 'count', 'sheet', null, 'usm_events', 'public', true, 'approved', 26),
  ('active_chapters', 'Active chapters', 'Distinct schools in the latest school-year tab of SSA NETWORK YoY.', 'count', 'sheet', null, 'ssa_network_yoy', 'public', true, 'approved', 26)
on conflict (org_id, key) do nothing;

-- Refresh every approved SQL metric. A metric whose view fails keeps its rows
-- but with value null ("unavailable") and the error in source_ref.
create or replace function public.refresh_sql_metric_snapshots() returns int
language plpgsql security definer set search_path = public as $$
declare
  d       public.metric_definitions;
  v_start timestamptz := clock_timestamp();
  v_n     int;
  v_total int := 0;
begin
  for d in select * from public.metric_definitions where source_kind = 'sql' and status = 'approved' order by key loop
    begin
      execute format(
        'insert into public.metric_snapshots (org_id, metric_key, period, dims, value, computed_at, source_ref)
         select $1, $2, period, dims, value, $3, source_ref from public.%I
         on conflict on constraint metric_snapshots_unique
         do update set value = excluded.value, computed_at = excluded.computed_at, source_ref = excluded.source_ref',
        d.sql_view)
      using d.org_id, d.key, v_start;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
      -- Groups that disappeared (e.g. no grants left in a stage) drop out.
      delete from public.metric_snapshots
       where org_id = d.org_id and metric_key = d.key and computed_at < v_start;
    exception when others then
      update public.metric_snapshots
         set value = null, computed_at = v_start,
             source_ref = source_ref || jsonb_build_object('error', sqlerrm)
       where org_id = d.org_id and metric_key = d.key;
      raise notice 'refresh_sql_metric_snapshots: % failed: %', d.key, sqlerrm;
    end;
  end loop;
  return v_total;
end;
$$;

-- The only metrics anon can read. Runs with the view owner's rights on purpose
-- (anon has no access to the tables underneath); it filters to approved,
-- public_safe metrics and hides any count under 5.
create or replace view public.public_metrics as
  select d.key as metric_key, d.label, d.unit, s.period, s.dims,
         case when s.value is not null and s.value < 5 then null else s.value end as value,
         (s.value is not null and s.value < 5) as suppressed,
         s.computed_at
    from public.metric_definitions d
    join public.metric_snapshots s on s.org_id = d.org_id and s.metric_key = d.key
   where d.status = 'approved' and d.public_safe;

-- ── 7. Row-level security and grants ───────────────────────────────────────
alter table public.orgs               enable row level security;
alter table public.org_sources        enable row level security;
alter table public.metric_definitions enable row level security;
alter table public.metric_snapshots   enable row level security;
alter table public.sync_runs          enable row level security;
alter table public.site_sections      enable row level security;
alter table public.approvals          enable row level security;
alter table public.approval_reviewers enable row level security;

drop policy if exists orgs_director_read on public.orgs;
create policy orgs_director_read on public.orgs for select using (public.is_director());

drop policy if exists org_sources_director_all on public.org_sources;
create policy org_sources_director_all on public.org_sources for all
  using (public.is_director()) with check (public.is_director());

drop policy if exists metric_definitions_staff_read on public.metric_definitions;
create policy metric_definitions_staff_read on public.metric_definitions for select using (public.is_staff());
drop policy if exists metric_definitions_director_write on public.metric_definitions;
create policy metric_definitions_director_write on public.metric_definitions for all
  using (public.is_director()) with check (public.is_director());

drop policy if exists metric_snapshots_staff_read on public.metric_snapshots;
create policy metric_snapshots_staff_read on public.metric_snapshots for select using (public.is_staff());

drop policy if exists sync_runs_director_read on public.sync_runs;
create policy sync_runs_director_read on public.sync_runs for select using (public.is_director());

drop policy if exists site_sections_public_read on public.site_sections;
create policy site_sections_public_read on public.site_sections for select using (true);
drop policy if exists site_sections_director_write on public.site_sections;
create policy site_sections_director_write on public.site_sections for all
  using (public.is_director()) with check (public.is_director());

-- Approvals change only through the functions above (no insert/update policies).
drop policy if exists approvals_director_read on public.approvals;
create policy approvals_director_read on public.approvals for select using (public.is_director());
drop policy if exists approvals_requester_read on public.approvals;
create policy approvals_requester_read on public.approvals for select
  using (requested_by_profile is not null and requested_by_profile = auth.uid());

-- Named Sikhi reviewers see the items waiting on them (they may not be directors).
drop policy if exists approvals_sikhi_reviewer_read on public.approvals;
create policy approvals_sikhi_reviewer_read on public.approvals for select
  using (reviewer_role = 'sikhi' and exists (
    select 1 from public.approval_reviewers ar
     where ar.org_id = approvals.org_id and ar.profile_id = auth.uid() and ar.role = 'sikhi'));
drop policy if exists approval_reviewers_director_all on public.approval_reviewers;
create policy approval_reviewers_director_all on public.approval_reviewers for all
  using (public.is_director()) with check (public.is_director());
drop policy if exists approval_reviewers_self_read on public.approval_reviewers;
create policy approval_reviewers_self_read on public.approval_reviewers for select using (profile_id = auth.uid());

-- Views run with their owner's rights, so the raw metric views must not be
-- reachable through the API. Only public_metrics is.
do $$
declare v text;
begin
  for v in select table_name from information_schema.views
            where table_schema = 'public' and table_name like 'metric\_%' loop
    execute format('revoke all on public.%I from public, anon, authenticated', v);
  end loop;
end $$;
revoke all on public.public_metrics from public, anon, authenticated;
grant select on public.public_metrics to anon, authenticated;

revoke execute on function public.refresh_sql_metric_snapshots() from public, anon, authenticated;
revoke execute on function public.decide_approval(uuid, text) from public, anon;
revoke execute on function public.revert_approval(uuid) from public, anon;
revoke execute on function public.sikhi_signoff(uuid) from public, anon;
revoke execute on function public.request_site_edit(text, text, jsonb, boolean) from public, anon;
grant execute on function public.decide_approval(uuid, text) to authenticated;
grant execute on function public.revert_approval(uuid) to authenticated;
grant execute on function public.sikhi_signoff(uuid) to authenticated;
grant execute on function public.request_site_edit(text, text, jsonb, boolean) to authenticated;
revoke execute on function public.mirror_content_change_approval() from public, anon, authenticated;
revoke execute on function public.mirror_staged_update_approval() from public, anon, authenticated;
revoke execute on function public.sikhi_gate_blocks(text, uuid) from public, anon, authenticated;

-- ── 8. Schedules ───────────────────────────────────────────────────────────
-- Same Vault secrets as 019 (project_url, cron_secret).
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
  if p_job is null or p_job not in ('sheets') then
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
declare
  r record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice '021: pg_cron and/or pg_net not installed; skipping metric schedules. Enable both, then re-run this migration.';
    return;
  end if;

  for r in
    select jobid from cron.job where jobname in ('usm_metrics_refresh_sql', 'usm_metrics_sheets')
  loop
    perform cron.unschedule(r.jobid);
  end loop;

  -- Hourly at :07.
  perform cron.schedule('usm_metrics_refresh_sql', '7 * * * *',
    $cmd$select public.refresh_sql_metric_snapshots()$cmd$);
  -- Daily 12:20 UTC (before the 13:00 UTC Monday pulse).
  perform cron.schedule('usm_metrics_sheets', '20 12 * * *',
    $cmd$select public.invoke_usm_metrics('sheets')$cmd$);
end $$;

-- First fill, so dashboards have numbers before the first cron tick.
select public.refresh_sql_metric_snapshots();
