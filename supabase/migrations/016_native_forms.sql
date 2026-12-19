-- 016 · Refresh step 4b: native replacements for the external Google Forms.
--
--   network_signups   replaces the SSA Collective Google Form (forms.gle/wHkPjPA8JVDuFSXE8)
--   program_interest  replaces the LSAT Prep and Salok Mahala 9 Series sign-up forms
--
-- Same model as newsletter_subscribers (003): the public never touches these
-- tables directly. /api/join-network and /api/program-interest insert with the
-- service role after a honeypot and rate-limit check. Only directors and USM
-- admins (public.is_admin()) can read or update rows, from /portal/signups.
--
-- Data kept to the minimum the team needs to follow up: no phone numbers, no
-- addresses, nothing about donations. Joining is opt-in and asks nothing of
-- a chapter in return.

begin;

create table if not exists public.network_signups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) <= 120),
  email text not null check (char_length(email) <= 254),
  school text not null check (char_length(school) <= 160),
  ssa_name text check (char_length(ssa_name) <= 160),
  role text not null default 'member' check (role in ('board', 'member', 'starting', 'other')),
  message text check (char_length(message) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'archived')),
  source text check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);

create index if not exists network_signups_created_idx on public.network_signups (created_at desc);

create table if not exists public.program_interest (
  id uuid primary key default gen_random_uuid(),
  program_slug text not null check (char_length(program_slug) <= 80),
  name text not null check (char_length(name) <= 120),
  email text not null check (char_length(email) <= 254),
  school text check (char_length(school) <= 160),
  message text check (char_length(message) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'archived')),
  source text check (char_length(source) <= 40),
  created_at timestamptz not null default now(),
  unique (program_slug, email)
);

create index if not exists program_interest_program_idx on public.program_interest (program_slug, created_at desc);

alter table public.network_signups enable row level security;
alter table public.program_interest enable row level security;

-- Directors and USM admins read and triage. No public policies at all: the
-- anon and authenticated roles can't read, insert, update or delete.
create policy "network_signups admin read" on public.network_signups
  for select using ((select public.is_admin()));
create policy "network_signups admin update" on public.network_signups
  for update using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "program_interest admin read" on public.program_interest
  for select using ((select public.is_admin()));
create policy "program_interest admin update" on public.program_interest
  for update using ((select public.is_admin())) with check ((select public.is_admin()));

commit;
