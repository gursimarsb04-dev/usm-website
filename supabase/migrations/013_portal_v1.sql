-- ============================================================
-- USM Portal v1 — usable product foundation (Phase 1)
-- ============================================================
-- ADDITIVE on top of 001–012. Nothing dropped.
--
-- - Guard profiles.ssa_id (users cannot switch chapter)
-- - Events public read: approved (+ is_current) only
-- - content_changes status + apply/revert helpers
-- - Grant stage history + move_grant_stage
-- - Help request message thread
-- - Resources index, site_settings, integration_status
-- - Chapter network_status / leaders_confirmed
-- - Inbox SQL views (security_invoker)
-- ============================================================

-- ------------------------------------------------------------
-- 1. Profiles: block self ssa_id changes; adoption fields
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists last_seen_at timestamptz,
  add column if not exists invited_by uuid references public.profiles(id) on delete set null;

create or replace function public.profiles_guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Role changes: directors / service role only
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'only a director can change a role' using errcode = '42501';
  end if;
  -- Chapter affiliation: directors / service role only
  if new.ssa_id is distinct from old.ssa_id
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'only a director can change chapter affiliation' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------
-- 2. Chapters: network status + leaders confirmation
-- ------------------------------------------------------------
alter table public.ssas
  add column if not exists network_status text not null default 'unknown'
    check (network_status in ('active', 'inactive', 'unknown')),
  add column if not exists leaders_confirmed boolean not null default false,
  add column if not exists last_activity_at timestamptz;

-- Align network_status with existing status / is_current where possible
update public.ssas
set network_status = case
  when coalesce(is_current, false) and status = 'live' then 'active'
  when status = 'inactive' then 'inactive'
  else 'unknown'
end
where network_status = 'unknown';

-- ------------------------------------------------------------
-- 3. Events: restrict public read; optional recap fields
-- ------------------------------------------------------------
alter table public.events
  add column if not exists recap_url text,
  add column if not exists attendance_count int,
  add column if not exists registration_source text;

drop policy if exists "events public read" on public.events;
create policy "events public read" on public.events for select
  using (
    status = 'approved'
    and coalesce(is_current, true) = true
  );

-- Staff / leaders still need full visibility (existing leader policies cover
-- their chapter; add staff read for triage).
drop policy if exists "events staff read" on public.events;
create policy "events staff read" on public.events for select
  using ((select public.is_staff()));

-- ------------------------------------------------------------
-- 4. Grants: Notion mirror fields + stage history
-- ------------------------------------------------------------
alter table public.grants
  add column if not exists notion_page_id text,
  add column if not exists year text,
  add column if not exists currency text,
  add column if not exists stage_changed_at timestamptz,
  add column if not exists drive_folder_url text,
  add column if not exists funder_id text;

create table if not exists public.grant_stage_history (
  id uuid primary key default gen_random_uuid(),
  grant_id uuid not null references public.grants(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists grant_stage_history_grant_id_idx
  on public.grant_stage_history (grant_id, changed_at desc);

alter table public.grant_stage_history enable row level security;

drop policy if exists "grant_stage_history staff read" on public.grant_stage_history;
create policy "grant_stage_history staff read" on public.grant_stage_history for select
  using (
    (select public.is_admin())
    or (
      (select public.is_sevadaar())
      and exists (
        select 1 from public.grants g
        where g.id = grant_id and g.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "grant_stage_history director write" on public.grant_stage_history;
create policy "grant_stage_history director write" on public.grant_stage_history for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.move_grant_stage(p_grant_id uuid, p_stage text)
returns public.grants
language plpgsql security definer set search_path = public as $$
declare
  g public.grants;
  old_stage text;
begin
  if not public.is_admin()
     and not (
       public.is_sevadaar()
       and exists (select 1 from public.grants where id = p_grant_id and owner_id = auth.uid())
     ) then
    raise exception 'not allowed to move grant stage' using errcode = '42501';
  end if;

  select * into g from public.grants where id = p_grant_id for update;
  if not found then
    raise exception 'grant not found' using errcode = 'P0002';
  end if;

  old_stage := g.stage;
  if old_stage is distinct from p_stage then
    update public.grants
      set stage = p_stage, stage_changed_at = now()
      where id = p_grant_id
      returning * into g;
    insert into public.grant_stage_history (grant_id, from_stage, to_stage, changed_by)
      values (p_grant_id, old_stage, p_stage, auth.uid());
  end if;
  return g;
end;
$$;

revoke all on function public.move_grant_stage(uuid, text) from public;
grant execute on function public.move_grant_stage(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 5. Tasks: optional chapter link
-- ------------------------------------------------------------
alter table public.tasks
  add column if not exists notion_page_id text,
  add column if not exists ssa_id uuid references public.ssas(id) on delete set null;

create index if not exists tasks_ssa_id_idx on public.tasks (ssa_id);

-- ------------------------------------------------------------
-- 6. Help request message thread
-- ------------------------------------------------------------
create table if not exists public.help_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.help_requests(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists help_request_messages_request_id_idx
  on public.help_request_messages (request_id, created_at);

alter table public.help_request_messages enable row level security;

drop policy if exists "help_request_messages director all" on public.help_request_messages;
create policy "help_request_messages director all" on public.help_request_messages for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "help_request_messages participant read" on public.help_request_messages;
create policy "help_request_messages participant read" on public.help_request_messages for select
  using (
    exists (
      select 1 from public.help_requests h
      where h.id = request_id
        and (
          (public.is_ssa_leader() and h.ssa_id = public.my_ssa())
          or (public.is_sevadaar() and h.assigned_to = auth.uid())
          or public.is_admin()
        )
    )
  );

drop policy if exists "help_request_messages participant insert" on public.help_request_messages;
create policy "help_request_messages participant insert" on public.help_request_messages for insert
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.help_requests h
      where h.id = request_id
        and (
          (public.is_ssa_leader() and h.ssa_id = public.my_ssa())
          or (public.is_sevadaar() and h.assigned_to = auth.uid())
          or public.is_admin()
        )
    )
  );

-- ------------------------------------------------------------
-- 7. content_changes: status machine + apply / revert
-- ------------------------------------------------------------
alter table public.content_changes
  add column if not exists status text,
  add column if not exists applied_at timestamptz,
  add column if not exists reverted_at timestamptz,
  add column if not exists requested_by_role text,
  add column if not exists ssa_id uuid references public.ssas(id) on delete set null,
  add column if not exists actor_kind text;

-- Backfill status from approved flag
update public.content_changes
set status = case
  when approved is true and applied_at is not null then 'applied'
  when approved is true then 'approved'
  when approved is false then 'rejected'
  else 'pending'
end
where status is null;

alter table public.content_changes
  alter column status set default 'pending';

update public.content_changes set status = 'pending' where status is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.content_changes'::regclass
      and conname = 'content_changes_status_check'
  ) then
    alter table public.content_changes
      add constraint content_changes_status_check
      check (status in ('pending', 'approved', 'rejected', 'applied', 'reverted'));
  end if;
end $$;

update public.content_changes
set actor_kind = case when source = 'ai' then 'ai' else 'human' end
where actor_kind is null;

create index if not exists content_changes_status_idx on public.content_changes (status);

-- Allowed tables/fields for apply/revert (chapter-owned + USM content)
create or replace function public.apply_content_change(p_change_id uuid)
returns public.content_changes
language plpgsql security definer set search_path = public as $$
declare
  ch public.content_changes;
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'only a director can apply content changes' using errcode = '42501';
  end if;

  select * into ch from public.content_changes where id = p_change_id for update;
  if not found then
    raise exception 'change not found' using errcode = 'P0002';
  end if;
  if ch.status in ('applied') then
    return ch;
  end if;
  if ch.status = 'rejected' then
    raise exception 'cannot apply a rejected change';
  end if;
  if ch.row_id is null then
    raise exception 'change has no target row';
  end if;

  v := ch.after_json;

  if ch.table_name = 'chapter_page_content' then
    if ch.field_name = 'about' then
      update public.chapter_page_content set about = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'join_url' then
      update public.chapter_page_content set join_url = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'socials' then
      update public.chapter_page_content set socials = coalesce(v, '{}'::jsonb) where id = ch.row_id;
    elsif ch.field_name = 'leaders' then
      update public.chapter_page_content set leaders = coalesce(v, '[]'::jsonb) where id = ch.row_id;
    else
      raise exception 'unsupported chapter_page_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'announcements' then
    if ch.field_name = 'title' then
      update public.announcements set title = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.announcements set body = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.announcements set published = (v #>> '{}')::boolean where id = ch.row_id;
    else
      raise exception 'unsupported announcements field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'page_sections' then
    if ch.field_name = 'heading' then
      update public.page_sections set heading = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.page_sections set body = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.page_sections set published = (v #>> '{}')::boolean where id = ch.row_id;
    else
      raise exception 'unsupported page_sections field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'programs_content' then
    if ch.field_name = 'title' then
      update public.programs_content set title = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'summary' then
      update public.programs_content set summary = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.programs_content set body = v #>> '{}' where id = ch.row_id;
    else
      raise exception 'unsupported programs_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'faqs' then
    if ch.field_name = 'question' then
      update public.faqs set question = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'answer' then
      update public.faqs set answer = v #>> '{}' where id = ch.row_id;
    else
      raise exception 'unsupported faqs field: %', ch.field_name;
    end if;
  else
    raise exception 'unsupported table for apply: %', ch.table_name;
  end if;

  update public.content_changes
    set status = 'applied',
        approved = true,
        approved_at = coalesce(approved_at, now()),
        approved_by = coalesce(approved_by, auth.uid()),
        applied_at = now()
    where id = p_change_id
    returning * into ch;

  return ch;
end;
$$;

create or replace function public.revert_content_change(p_change_id uuid)
returns public.content_changes
language plpgsql security definer set search_path = public as $$
declare
  ch public.content_changes;
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'only a director can revert content changes' using errcode = '42501';
  end if;

  select * into ch from public.content_changes where id = p_change_id for update;
  if not found then
    raise exception 'change not found' using errcode = 'P0002';
  end if;
  if ch.status <> 'applied' then
    raise exception 'only applied changes can be reverted';
  end if;
  if ch.row_id is null then
    raise exception 'change has no target row';
  end if;

  v := ch.before_json;

  if ch.table_name = 'chapter_page_content' then
    if ch.field_name = 'about' then
      update public.chapter_page_content set about = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'join_url' then
      update public.chapter_page_content set join_url = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'socials' then
      update public.chapter_page_content set socials = coalesce(v, '{}'::jsonb) where id = ch.row_id;
    elsif ch.field_name = 'leaders' then
      update public.chapter_page_content set leaders = coalesce(v, '[]'::jsonb) where id = ch.row_id;
    else
      raise exception 'unsupported chapter_page_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'announcements' then
    if ch.field_name = 'title' then
      update public.announcements set title = coalesce(v #>> '{}', title) where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.announcements set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.announcements set published = coalesce((v #>> '{}')::boolean, published) where id = ch.row_id;
    else
      raise exception 'unsupported announcements field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'page_sections' then
    if ch.field_name = 'heading' then
      update public.page_sections set heading = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.page_sections set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.page_sections set published = coalesce((v #>> '{}')::boolean, published) where id = ch.row_id;
    else
      raise exception 'unsupported page_sections field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'programs_content' then
    if ch.field_name = 'title' then
      update public.programs_content set title = coalesce(v #>> '{}', title) where id = ch.row_id;
    elsif ch.field_name = 'summary' then
      update public.programs_content set summary = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.programs_content set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    else
      raise exception 'unsupported programs_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'faqs' then
    if ch.field_name = 'question' then
      update public.faqs set question = coalesce(v #>> '{}', question) where id = ch.row_id;
    elsif ch.field_name = 'answer' then
      update public.faqs set answer = coalesce(v #>> '{}', answer) where id = ch.row_id;
    else
      raise exception 'unsupported faqs field: %', ch.field_name;
    end if;
  else
    raise exception 'unsupported table for revert: %', ch.table_name;
  end if;

  update public.content_changes
    set status = 'reverted', reverted_at = now()
    where id = p_change_id
    returning * into ch;

  return ch;
end;
$$;

revoke all on function public.apply_content_change(uuid) from public;
revoke all on function public.revert_content_change(uuid) from public;
grant execute on function public.apply_content_change(uuid) to authenticated;
grant execute on function public.revert_content_change(uuid) to authenticated;

-- ------------------------------------------------------------
-- 8. Resources (Second Brain index — links only)
-- ------------------------------------------------------------
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  audience text not null
    check (audience in ('director', 'sevadaar', 'ssa_leader', 'public')),
  area text,
  notion_url text,
  drive_url text,
  summary text,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  year text,
  is_current boolean not null default true,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists resources_audience_idx on public.resources (audience, area);

alter table public.resources enable row level security;

drop policy if exists "resources director all" on public.resources;
create policy "resources director all" on public.resources for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "resources signed-in read" on public.resources;
create policy "resources signed-in read" on public.resources for select
  using (
    auth.uid() is not null
    and status = 'published'
    and is_current = true
    and (
      audience = 'public'
      or (audience = 'ssa_leader' and (select public.is_ssa_leader() or public.is_staff()))
      or (audience = 'sevadaar' and (select public.is_staff()))
      or (audience = 'director' and (select public.is_admin()))
    )
  );

drop trigger if exists resources_set_updated_at on public.resources;
create trigger resources_set_updated_at
  before update on public.resources
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- 9. Site settings + integration status
-- ------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.site_settings enable row level security;

drop policy if exists "site_settings public read" on public.site_settings;
create policy "site_settings public read" on public.site_settings for select
  using (key in ('chapter_count_label', 'directory_note'));

drop policy if exists "site_settings director all" on public.site_settings;
create policy "site_settings director all" on public.site_settings for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.site_settings (key, value) values
  ('chapter_count_label', '"43 SSAs"'::jsonb),
  ('directory_note', '"More chapters are being added to the directory."'::jsonb)
on conflict (key) do update set value = excluded.value;

create table if not exists public.integration_status (
  name text primary key,
  status text not null default 'not_connected'
    check (status in ('connected', 'not_connected', 'error', 'coming_soon')),
  last_sync_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

alter table public.integration_status enable row level security;

drop policy if exists "integration_status staff read" on public.integration_status;
create policy "integration_status staff read" on public.integration_status for select
  using ((select public.is_staff()));

drop policy if exists "integration_status director write" on public.integration_status;
create policy "integration_status director write" on public.integration_status for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.integration_status (name, status) values
  ('mailchimp', 'coming_soon'),
  ('google_ads', 'coming_soon'),
  ('slack_digest', 'coming_soon'),
  ('notion_resources', 'coming_soon'),
  ('brevo_smtp', 'not_connected')
on conflict (name) do nothing;

-- ------------------------------------------------------------
-- 10. Announcements: audience
-- ------------------------------------------------------------
alter table public.announcements
  add column if not exists audience text not null default 'public'
    check (audience in ('public', 'ssa_leader', 'staff', 'director')),
  add column if not exists ssa_id uuid references public.ssas(id) on delete cascade;

-- ------------------------------------------------------------
-- 11. Inbox views (security_invoker so RLS still applies)
-- ------------------------------------------------------------
create or replace view public.v_inbox_pending_changes
  with (security_invoker = true) as
select
  c.id,
  c.table_name,
  c.row_id,
  c.field_name,
  c.before_json,
  c.after_json,
  c.source,
  c.actor_kind,
  c.status,
  c.ssa_id,
  c.changed_by,
  c.created_at,
  c.notes
from public.content_changes c
where c.status = 'pending'
order by c.created_at desc;

create or replace view public.v_inbox_new_help
  with (security_invoker = true) as
select
  h.id,
  h.ssa_id,
  h.category,
  h.description,
  h.urgency,
  h.status,
  h.assigned_to,
  h.created_at,
  s.name as chapter_name,
  s.slug as chapter_slug
from public.help_requests h
left join public.ssas s on s.id = h.ssa_id
where h.status = 'new'
order by
  case h.urgency when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
  h.created_at desc;

create or replace view public.v_grants_due_14d
  with (security_invoker = true) as
select
  g.id,
  g.title,
  g.funder,
  g.stage,
  g.deadline,
  g.owner_id,
  g.amount,
  (g.deadline - current_date) as days_left
from public.grants g
where g.deadline is not null
  and g.deadline >= current_date
  and g.deadline <= current_date + 14
  and g.stage not in ('awarded', 'declined')
order by g.deadline asc;

create or replace view public.v_tasks_overdue
  with (security_invoker = true) as
select
  t.id,
  t.title,
  t.status,
  t.due_date,
  t.owner_id,
  t.project_id,
  t.linked_grant_id,
  (current_date - t.due_date) as days_overdue
from public.tasks t
where t.due_date is not null
  and t.due_date < current_date
  and t.status not in ('done', 'cancelled')
order by t.due_date asc;

grant select on public.v_inbox_pending_changes to authenticated;
grant select on public.v_inbox_new_help to authenticated;
grant select on public.v_grants_due_14d to authenticated;
grant select on public.v_tasks_overdue to authenticated;

-- ------------------------------------------------------------
-- 12. Chapter memberships (additive; profiles.ssa_id still primary in v1)
-- ------------------------------------------------------------
create table if not exists public.chapter_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ssa_id uuid not null references public.ssas(id) on delete cascade,
  role_in_chapter text not null default 'leader',
  school_year text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, ssa_id, school_year)
);

alter table public.chapter_memberships enable row level security;

drop policy if exists "chapter_memberships director all" on public.chapter_memberships;
create policy "chapter_memberships director all" on public.chapter_memberships for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "chapter_memberships own read" on public.chapter_memberships;
create policy "chapter_memberships own read" on public.chapter_memberships for select
  using (user_id = auth.uid() or (select public.is_staff()));

revoke all on public.grant_stage_history, public.help_request_messages,
  public.resources, public.site_settings, public.integration_status,
  public.chapter_memberships
  from anon;

notify pgrst, 'reload schema';
