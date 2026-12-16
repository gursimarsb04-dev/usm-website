-- ============================================================
-- Content currency: year + is_current
-- ============================================================
-- Lets outdated Notion rows stay in the database without appearing on the
-- public site. Public readers should filter `is_current = true`.
--
-- When the Notion export gains `year` / currency (Current|Outdated|Unknown)
-- and ships chapters_current.json / events_current.json /
-- programs_and_content_current.json, re-run seed.sql built from those files.
-- ============================================================

-- Chapters
alter table public.ssas
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

-- Events
alter table public.events
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

-- Editable content layer
alter table public.page_sections
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

alter table public.announcements
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

alter table public.faqs
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

alter table public.programs_content
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

alter table public.team_members
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

alter table public.chapter_page_content
  add column if not exists year text,
  add column if not exists is_current boolean not null default true;

-- Helpful indexes for public filters
create index if not exists ssas_is_current_idx on public.ssas (is_current) where is_current;
create index if not exists events_is_current_idx on public.events (is_current) where is_current;
create index if not exists page_sections_is_current_idx on public.page_sections (is_current) where is_current;
create index if not exists programs_content_is_current_idx on public.programs_content (is_current) where is_current;

comment on column public.ssas.is_current is 'False = outdated; hide from public site. Prefer seeding from *_current.json.';
comment on column public.events.is_current is 'False = outdated; hide from public site.';
comment on column public.page_sections.is_current is 'False = outdated; hide from public site.';

-- Tighten public SELECT policies so outdated rows stay invisible to anon
-- even if a client forgets to filter. Staff still see everything via existing
-- director/staff policies from 011.
drop policy if exists "page_sections public read" on public.page_sections;
create policy "page_sections public read" on public.page_sections for select
  using (published and is_current);

drop policy if exists "faqs public read" on public.faqs;
create policy "faqs public read" on public.faqs for select
  using (published and is_current);

drop policy if exists "programs_content public read" on public.programs_content;
create policy "programs_content public read" on public.programs_content for select
  using (published and is_current);

drop policy if exists "team_members public read" on public.team_members;
create policy "team_members public read" on public.team_members for select
  using (published and is_current);

drop policy if exists "announcements public read" on public.announcements;
create policy "announcements public read" on public.announcements for select
  using (
    published
    and is_current
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );

-- ssas / events / chapter_page_content already allow broad public read;
-- keep that, but document that the app filters is_current = true. Adding a
-- hard RLS filter on ssas would break legacy /ssas directory rows that are
-- still useful as inactive markers — inactive status already hides them.
