-- ============================================================
-- USM Platform — roles, editable content layer, ops dashboard
-- ============================================================
-- ADDITIVE on top of 001-010. Nothing here drops or rewrites an existing table.
-- Run in the Supabase SQL Editor (or `supabase db push`), then run seed.sql.
--
-- Sections
--   1. Role system (profiles.role, helper functions, role-escalation guard)
--   2. Content tables  — public-readable, AI-editable (flat fields, stable slugs)
--   3. Ops tables      — projects, tasks, grants, help requests
--   4. Directors-only  — donors, gifts, email segments, Google Ads metrics
--   5. AI + audit      — ai_helpers, ai_messages, content_changes
--   6. Indexes
--   7. Row Level Security
--
-- Roles
--   director    full access (replaces usm_admin; usm_admin is still accepted)
--   sevadaar    USM volunteer/staff: sees + edits only grants/tasks assigned to them
--   ssa_leader  chapter leader: scoped to their own chapter (profiles.ssa_id)
--   viewer      signed-in, no write access to anything
--
-- NOTE: profiles.role still DEFAULTS to 'ssa_leader' (unchanged from 001) so
-- the existing portal signup / affiliation flow keeps working.
-- ============================================================


-- ============================================================
-- 1. ROLE SYSTEM
-- ============================================================

-- Drop whatever check constraint currently guards profiles.role (001 created it
-- with an auto-generated name), then add the widened one. usm_admin stays in the
-- list for backward compatibility.
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('director', 'sevadaar', 'ssa_leader', 'viewer', 'usm_admin'));

-- Existing admins become directors. is_admin() accepts both anyway.
update public.profiles set role = 'director' where role = 'usm_admin';

-- Current user's role (null when signed out).
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Admin == director (usm_admin kept as a legacy alias).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('director', 'usm_admin')
  );
$$;

create or replace function public.is_director() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('director', 'usm_admin')
  );
$$;

create or replace function public.is_sevadaar() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'sevadaar'
  );
$$;

create or replace function public.is_ssa_leader() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ssa_leader'
  );
$$;

-- Directors + sevadaars: anyone on the USM team (not chapter leaders/viewers).
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('director', 'usm_admin', 'sevadaar')
  );
$$;

-- my_ssa() is unchanged (001 / 008).

-- Generic updated_at maintenance.
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 001's "profiles self update" policy lets a user update ANY column of their own
-- row, including `role`. With real roles that is a privilege-escalation hole, so
-- block role changes unless the caller is a director. auth.uid() is null for the
-- SQL editor / service role, so server-side and manual changes still work.
create or replace function public.profiles_guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'only a director can change a role' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.profiles_guard_role();

-- Directors manage everyone's profile; USM staff can see who else is on the team
-- (needed for "owner" pickers on grants/tasks). Chapter leaders' profiles stay
-- private to themselves and directors.
create policy "profiles director update" on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());
create policy "profiles staff read team" on public.profiles for select
  using (public.is_staff() and role in ('director', 'usm_admin', 'sevadaar'));


-- ============================================================
-- 2. CONTENT TABLES (public read when published; directors write)
-- ============================================================
-- Flat columns + stable slugs so an AI agent can address a row by slug and a
-- field by name. Edits made by AI are logged in content_changes (section 5).
-- `is_example` flags seed rows that are placeholders, not real USM content.

create table public.page_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,                -- stable id, e.g. 'home-hero'
  page_path text not null,                  -- e.g. '/', '/about'
  heading text,
  body text,
  sort_order int not null default 0,
  published boolean not null default true,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  body text,
  starts_at timestamptz,                    -- null = visible immediately
  ends_at timestamptz,                      -- null = no expiry
  published boolean not null default false,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  question text not null,
  answer text not null,
  category text,
  sort_order int not null default 0,
  published boolean not null default true,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Supabase content layer for programs. May coexist with Sanity.
create table public.programs_content (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  summary text,
  body text,
  sort_order int not null default 0,
  published boolean not null default true,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Public "team" page. Names / titles / bios ONLY — no phone, email or address.
create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  title_role text,
  bio text,
  sort_order int not null default 0,
  published boolean not null default true,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Editable fields for a chapter's landing page (/ssas/<slug>), kept separate from
-- ssas so the column-level grants from 002/009 are not disturbed and chapter
-- leaders can edit this without touching ssas.pin etc.
create table public.chapter_page_content (
  id uuid primary key default gen_random_uuid(),
  ssa_id uuid not null unique references public.ssas(id) on delete cascade,
  about text,
  join_url text,
  socials jsonb not null default '{}'::jsonb,   -- {"instagram": "handle", "linktree": "url", ...}
  leaders jsonb not null default '[]'::jsonb,   -- [{"name": "...", "role": "President"}] names only
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- ============================================================
-- 3. OPS TABLES
-- ============================================================

-- Grant pipeline. Stage order mirrors the workflow:
-- research -> selected -> waiting_approval -> draft_zero -> consulting_review
-- -> submitted -> awarded | declined -> reporting_due
create table public.grants (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  funder text not null,
  amount numeric(12, 2),
  deadline date,
  platform_url text,                        -- application portal
  owner_id uuid references public.profiles(id) on delete set null,
  doc_link text,                            -- working doc (Drive/Notion)
  notes text,
  decision_date date,
  report_due date,
  stage text not null default 'research'
    check (stage in (
      'research', 'selected', 'waiting_approval', 'draft_zero',
      'consulting_review', 'submitted', 'awarded', 'declined', 'reporting_due'
    )),
  draft_zero_checklist jsonb not null default '[]'::jsonb,  -- [{"item": "...", "done": false}]
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'planned'
    check (status in ('planned', 'active', 'on_hold', 'done', 'cancelled')),
  owner_id uuid references public.profiles(id) on delete set null,
  due_date date,
  linked_grant_id uuid references public.grants(id) on delete set null,
  linked_event_id uuid references public.events(id) on delete set null,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  owner_id uuid references public.profiles(id) on delete set null,
  due_date date,
  linked_grant_id uuid references public.grants(id) on delete set null,
  linked_event_id uuid references public.events(id) on delete set null,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- SSA -> director "I need help" requests. (support_requests from 001 stays as the
-- older speaker/funding form; this is the dashboard's richer triage queue.)
create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  ssa_id uuid references public.ssas(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  category text not null default 'other'
    check (category in (
      'funding', 'speaker', 'event_help', 'marketing', 'website',
      'board_support', 'resource', 'other'
    )),
  description text not null,
  urgency text not null default 'normal'
    check (urgency in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'new'
    check (status in ('new', 'in_review', 'in_progress', 'resolved', 'declined')),
  assigned_to uuid references public.profiles(id) on delete set null,
  director_response text,                   -- visible to the submitting chapter
  resolved_at timestamptz,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- ============================================================
-- 4. DIRECTORS-ONLY: donors, gifts, email segments, Google Ads metrics
-- ============================================================

-- !! SENSITIVE — contains donor PII. Directors only (RLS below + anon/authenticated
-- !! have no policy that matches anyone else). Never seed real people.
create table public.donors (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  donor_type text not null default 'individual'
    check (donor_type in ('individual', 'foundation', 'corporate', 'other')),
  email text,
  phone text,
  notes text,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- !! SENSITIVE — gift history. Directors only.
create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.donors(id) on delete cascade,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'USD',
  gift_date date not null default current_date,
  method text,                              -- e.g. 'stripe', 'check', 'daf'
  campaign text,
  designation text,
  receipt_sent boolean not null default false,
  notes text,
  is_example boolean not null default false,
  created_at timestamptz not null default now()
);

-- Placeholder for Mailchimp audience sync. Subscribers themselves live in
-- newsletter_subscribers (003/004: directors-only read); a segment is just a named
-- filter over them plus the Mailchimp tag/list it maps to. Nothing syncs yet.
create table public.email_list_segments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  filter jsonb not null default '{}'::jsonb,  -- e.g. {"segment": "student"} over newsletter_subscribers
  mailchimp_list_id text,
  mailchimp_tag text,
  subscriber_count int,                       -- cached by the future sync job
  last_synced_at timestamptz,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Daily Google Ads (Ad Grants) export. Schema only; import job comes later.
create table public.google_ads_metrics (
  id uuid primary key default gen_random_uuid(),
  campaign text not null,
  day date not null,
  spend numeric(12, 2) not null default 0,
  impressions int not null default 0,
  clicks int not null default 0,
  ctr numeric(7, 4),                          -- fraction, e.g. 0.0525 = 5.25%
  conversions numeric(10, 2) not null default 0,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  unique (campaign, day)
);


-- ============================================================
-- 5. AI HELPERS + CONTENT AUDIT LOG
-- ============================================================

create table public.ai_helpers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'retired')),
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  ssa_id uuid references public.ssas(id) on delete set null,   -- null = USM-level
  user_id uuid not null references public.profiles(id) on delete cascade,
  helper_id uuid references public.ai_helpers(id) on delete set null,
  message text not null,
  response text,                              -- stub until the AI backend is wired
  status text not null default 'queued'
    check (status in ('queued', 'answered', 'needs_review', 'failed')),
  is_example boolean not null default false,
  created_at timestamptz not null default now()
);

-- Audit log for edits to content tables. `approved` is tri-state:
-- null = pending review, true = approved, false = rejected.
create table public.content_changes (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  row_id uuid,
  field_name text not null,
  before_json jsonb,
  after_json jsonb,
  changed_by uuid references public.profiles(id) on delete set null,
  source text not null check (source in ('human', 'ai')),
  approved boolean,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  notes text,
  is_example boolean not null default false,
  created_at timestamptz not null default now()
);

-- Stamp who/when when a director decides a change.
create or replace function public.content_changes_stamp_approval() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.approved is not null and old.approved is distinct from new.approved then
    new.approved_at = coalesce(new.approved_at, now());
    new.approved_by = coalesce(new.approved_by, auth.uid());
  end if;
  return new;
end;
$$;

create trigger content_changes_stamp_approval
  before update on public.content_changes
  for each row execute function public.content_changes_stamp_approval();

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array[
    'page_sections', 'announcements', 'faqs', 'programs_content', 'team_members',
    'chapter_page_content', 'grants', 'projects', 'tasks', 'help_requests',
    'donors', 'email_list_segments', 'ai_helpers'
  ] loop
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end $$;


-- ============================================================
-- 6. INDEXES (slug uniques are declared inline on the tables)
-- ============================================================

create index page_sections_page_path_idx on public.page_sections (page_path, sort_order);
create index announcements_window_idx on public.announcements (starts_at, ends_at);
create index faqs_category_idx on public.faqs (category, sort_order);

create index grants_stage_idx on public.grants (stage);
create index grants_owner_id_idx on public.grants (owner_id);
create index grants_deadline_idx on public.grants (deadline);

create index projects_owner_id_idx on public.projects (owner_id);
create index projects_linked_grant_id_idx on public.projects (linked_grant_id);
create index projects_linked_event_id_idx on public.projects (linked_event_id);

create index tasks_owner_id_idx on public.tasks (owner_id);
create index tasks_due_date_idx on public.tasks (due_date);
create index tasks_project_id_idx on public.tasks (project_id);
create index tasks_linked_grant_id_idx on public.tasks (linked_grant_id);
create index tasks_linked_event_id_idx on public.tasks (linked_event_id);

create index help_requests_ssa_id_idx on public.help_requests (ssa_id);
create index help_requests_submitted_by_idx on public.help_requests (submitted_by);
create index help_requests_assigned_to_idx on public.help_requests (assigned_to);
create index help_requests_status_idx on public.help_requests (status);

create index gifts_donor_id_idx on public.gifts (donor_id);
create index gifts_gift_date_idx on public.gifts (gift_date);
create index google_ads_metrics_day_idx on public.google_ads_metrics (day);

create index ai_messages_ssa_id_idx on public.ai_messages (ssa_id);
create index ai_messages_user_id_idx on public.ai_messages (user_id);
create index ai_messages_helper_id_idx on public.ai_messages (helper_id);

create index content_changes_approved_idx on public.content_changes (approved);
create index content_changes_row_idx on public.content_changes (table_name, row_id);
create index content_changes_changed_by_idx on public.content_changes (changed_by);
create index content_changes_approved_by_idx on public.content_changes (approved_by);


-- ============================================================
-- 7. ROW LEVEL SECURITY
-- ============================================================

alter table public.page_sections enable row level security;
alter table public.announcements enable row level security;
alter table public.faqs enable row level security;
alter table public.programs_content enable row level security;
alter table public.team_members enable row level security;
alter table public.chapter_page_content enable row level security;
alter table public.grants enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.help_requests enable row level security;
alter table public.donors enable row level security;
alter table public.gifts enable row level security;
alter table public.email_list_segments enable row level security;
alter table public.google_ads_metrics enable row level security;
alter table public.ai_helpers enable row level security;
alter table public.ai_messages enable row level security;
alter table public.content_changes enable row level security;

-- ── Content tables: public reads published rows; USM staff read everything
--    (drafts); directors write. ──
do $$
declare t text;
begin
  foreach t in array array[
    'page_sections', 'announcements', 'faqs', 'programs_content', 'team_members'
  ] loop
    execute format(
      'create policy %I on public.%I for select using (public.is_staff())',
      t || ' staff read', t);
    execute format(
      'create policy %I on public.%I for all
         using (public.is_admin()) with check (public.is_admin())',
      t || ' director write', t);
  end loop;
end $$;

create policy "page_sections public read" on public.page_sections for select
  using (published);
create policy "faqs public read" on public.faqs for select
  using (published);
create policy "programs_content public read" on public.programs_content for select
  using (published);
create policy "team_members public read" on public.team_members for select
  using (published);
create policy "announcements public read" on public.announcements for select
  using (
    published
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  );

-- ── chapter_page_content: public read (it IS the landing page); the chapter's
--    leader edits their own row; directors edit all. ──
create policy "chapter content public read" on public.chapter_page_content for select
  using (true);
create policy "chapter content leader insert" on public.chapter_page_content for insert
  with check ((ssa_id = public.my_ssa() and public.is_ssa_leader()) or public.is_admin());
create policy "chapter content leader update" on public.chapter_page_content for update
  using ((ssa_id = public.my_ssa() and public.is_ssa_leader()) or public.is_admin())
  with check ((ssa_id = public.my_ssa() and public.is_ssa_leader()) or public.is_admin());
create policy "chapter content director delete" on public.chapter_page_content for delete
  using (public.is_admin());

-- ── grants: directors full; a sevadaar sees and edits only grants they own. ──
create policy "grants director all" on public.grants for all
  using (public.is_admin()) with check (public.is_admin());
create policy "grants sevadaar read assigned" on public.grants for select
  using (public.is_sevadaar() and owner_id = auth.uid());
create policy "grants sevadaar update assigned" on public.grants for update
  using (public.is_sevadaar() and owner_id = auth.uid())
  with check (public.is_sevadaar() and owner_id = auth.uid());

-- ── tasks: directors full; a sevadaar sees/edits tasks assigned to them and can
--    create tasks for themselves. (Does not reference projects, so projects can
--    safely reference tasks below without policy recursion.) ──
create policy "tasks director all" on public.tasks for all
  using (public.is_admin()) with check (public.is_admin());
create policy "tasks sevadaar read assigned" on public.tasks for select
  using (public.is_sevadaar() and owner_id = auth.uid());
create policy "tasks sevadaar insert own" on public.tasks for insert
  with check (public.is_sevadaar() and owner_id = auth.uid());
create policy "tasks sevadaar update assigned" on public.tasks for update
  using (public.is_sevadaar() and owner_id = auth.uid())
  with check (public.is_sevadaar() and owner_id = auth.uid());

-- ── projects: directors full; a sevadaar sees projects they own or that contain a
--    task assigned to them (read-only). ──
create policy "projects director all" on public.projects for all
  using (public.is_admin()) with check (public.is_admin());
create policy "projects sevadaar read" on public.projects for select
  using (
    public.is_sevadaar()
    and (
      owner_id = auth.uid()
      or exists (
        select 1 from public.tasks t
        where t.project_id = projects.id and t.owner_id = auth.uid()
      )
    )
  );

-- ── help_requests: a chapter leader files and reads requests for their own
--    chapter; directors triage everything; a sevadaar sees ones assigned to them. ──
create policy "help_requests director all" on public.help_requests for all
  using (public.is_admin()) with check (public.is_admin());
create policy "help_requests leader read own chapter" on public.help_requests for select
  using (public.is_ssa_leader() and ssa_id = public.my_ssa());
create policy "help_requests leader insert own chapter" on public.help_requests for insert
  with check (
    public.is_ssa_leader()
    and ssa_id = public.my_ssa()
    and submitted_by = auth.uid()
    and status = 'new'
  );
create policy "help_requests sevadaar read assigned" on public.help_requests for select
  using (public.is_sevadaar() and assigned_to = auth.uid());
create policy "help_requests sevadaar update assigned" on public.help_requests for update
  using (public.is_sevadaar() and assigned_to = auth.uid())
  with check (public.is_sevadaar() and assigned_to = auth.uid());

-- ── DIRECTORS ONLY: donors, gifts, email segments ──
create policy "donors director only" on public.donors for all
  using (public.is_admin()) with check (public.is_admin());
create policy "gifts director only" on public.gifts for all
  using (public.is_admin()) with check (public.is_admin());
create policy "email_list_segments director only" on public.email_list_segments for all
  using (public.is_admin()) with check (public.is_admin());

-- Belt and suspenders: the anon role gets no table privileges at all on the
-- internal tables (RLS already denies, this removes them from the public API).
revoke all on public.donors, public.gifts, public.email_list_segments,
  public.grants, public.projects, public.tasks, public.help_requests,
  public.google_ads_metrics, public.ai_messages, public.content_changes
  from anon;

-- ── google_ads_metrics: directors write; USM staff read. ──
create policy "google_ads_metrics director write" on public.google_ads_metrics for all
  using (public.is_admin()) with check (public.is_admin());
create policy "google_ads_metrics staff read" on public.google_ads_metrics for select
  using (public.is_staff());

-- ── ai_helpers: signed-in users see active helpers; directors manage. ──
create policy "ai_helpers director all" on public.ai_helpers for all
  using (public.is_admin()) with check (public.is_admin());
create policy "ai_helpers signed-in read active" on public.ai_helpers for select
  using (auth.uid() is not null and status = 'active');

-- ── ai_messages: you see your own; you may only post as yourself, for your own
--    chapter; directors see/manage all. ──
create policy "ai_messages director all" on public.ai_messages for all
  using (public.is_admin()) with check (public.is_admin());
create policy "ai_messages own read" on public.ai_messages for select
  using (user_id = auth.uid());
create policy "ai_messages own insert" on public.ai_messages for insert
  with check (
    user_id = auth.uid()
    and status = 'queued'
    and response is null
    and (ssa_id is null or ssa_id = public.my_ssa())
  );

-- ── content_changes: directors review/approve everything. Signed-in users can
--    log their own human edits (pending) and read what they logged. AI changes are
--    written by the server with the service role. ──
create policy "content_changes director all" on public.content_changes for all
  using (public.is_admin()) with check (public.is_admin());
create policy "content_changes own read" on public.content_changes for select
  using (changed_by = auth.uid());
create policy "content_changes own insert" on public.content_changes for insert
  with check (
    changed_by = auth.uid()
    and source = 'human'
    and approved is null
  );

notify pgrst, 'reload schema';
