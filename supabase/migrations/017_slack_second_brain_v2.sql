-- 017: Slack Second Brain v2
-- Backing tables for the @USM Second Brain Slack bot (supabase/functions/second-brain-slack).
-- Additive only: creates new tables, touches no existing table, and is safe to re-run.
--
--   slack_event_dedup           Durable "seen this Slack event/message/click" keys, so retries and
--                               app_mention + message double-deliveries never produce double replies.
--   slack_bot_threads           Threads the bot has replied in: lets humans follow up without re-tagging.
--   staged_website_updates      Director-requested website changes. Approving only QUEUES a change;
--                               nothing here edits the live site.
--   second_brain_saved_outputs  Every card the bot generates (status 'draft'), plus what directors
--                               saved, queued for ads, or approved.
--   second_brain_review_flags   "Flag Outdated" clicks, so directors can clean up stale Second Brain docs.
--
-- Slack user IDs (e.g. U0123ABC) are stored as text. No names, emails or phone numbers are stored.
-- All writes come from the Edge Function with the service role. Directors can read and update
-- the queues through RLS (public.is_director(), from 011). Nobody else has access.

-- ── 1. Event dedup ──────────────────────────────────────────────────────────
create table if not exists public.slack_event_dedup (
  event_key  text primary key,
  created_at timestamptz not null default now()
);
create index if not exists slack_event_dedup_created_idx on public.slack_event_dedup (created_at);

-- ── 2. Threads the bot is active in ─────────────────────────────────────────
create table if not exists public.slack_bot_threads (
  channel_id    text not null,
  thread_ts     text not null,
  last_workflow text,
  reply_count   integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (channel_id, thread_ts)
);
create index if not exists slack_bot_threads_updated_idx on public.slack_bot_threads (updated_at desc);

-- ── 3. Staged website updates (queue only, never auto-deployed) ─────────────
create table if not exists public.staged_website_updates (
  id               uuid primary key default gen_random_uuid(),
  page             text,
  section          text not null,
  summary          text not null,
  current_copy     text,
  proposed_copy    text not null,
  review_flags     jsonb not null default '[]'::jsonb,
  status           text not null default 'pending_approval'
                   check (status in ('pending_approval', 'approved_queued', 'edit_requested')),
  requested_by     text,
  approved_by      text,
  approved_at      timestamptz,
  slack_channel    text,
  slack_thread_ts  text,
  slack_message_ts text,
  output_id        uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists staged_website_updates_status_idx on public.staged_website_updates (status, created_at desc);

-- ── 4. Saved / generated outputs ────────────────────────────────────────────
create table if not exists public.second_brain_saved_outputs (
  id                     uuid primary key default gen_random_uuid(),
  category               text not null default 'answer'
                         check (category in ('answer', 'grant', 'ad_set', 'website_update', 'event_pack', 'other')),
  title                  text not null,
  content                text not null,
  status                 text not null default 'draft'
                         check (status in ('draft', 'saved', 'ad_queue', 'approved_queued', 'edit_requested', 'archived')),
  saved_by               text,
  saved_at               timestamptz,
  requested_by           text,
  slack_channel          text,
  slack_thread_ts        text,
  slack_message_ts       text,
  sources                jsonb not null default '[]'::jsonb,
  metadata               jsonb not null default '{}'::jsonb,
  second_brain_source_id uuid,
  staged_update_id       uuid references public.staged_website_updates (id) on delete set null,
  parent_output_id       uuid references public.second_brain_saved_outputs (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists second_brain_saved_outputs_status_idx on public.second_brain_saved_outputs (status, created_at desc);
create index if not exists second_brain_saved_outputs_thread_idx on public.second_brain_saved_outputs (slack_channel, slack_thread_ts);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'staged_website_updates_output_id_fkey'
  ) then
    alter table public.staged_website_updates
      add constraint staged_website_updates_output_id_fkey
      foreign key (output_id) references public.second_brain_saved_outputs (id) on delete set null;
  end if;
end $$;

-- ── 5. Review flags ─────────────────────────────────────────────────────────
create table if not exists public.second_brain_review_flags (
  id              uuid primary key default gen_random_uuid(),
  flag_type       text not null default 'outdated' check (flag_type in ('outdated', 'incorrect', 'needs_review')),
  status          text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  note            text,
  source_ids      uuid[] not null default '{}',
  source_titles   text[] not null default '{}',
  output_id       uuid references public.second_brain_saved_outputs (id) on delete set null,
  flagged_by      text,
  slack_channel   text,
  slack_thread_ts text,
  resolved_by     uuid,
  resolved_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists second_brain_review_flags_status_idx on public.second_brain_review_flags (status, created_at desc);

-- ── updated_at triggers (public.set_updated_at from 011) ────────────────────
drop trigger if exists slack_bot_threads_set_updated_at on public.slack_bot_threads;
create trigger slack_bot_threads_set_updated_at before update on public.slack_bot_threads
  for each row execute function public.set_updated_at();
drop trigger if exists staged_website_updates_set_updated_at on public.staged_website_updates;
create trigger staged_website_updates_set_updated_at before update on public.staged_website_updates
  for each row execute function public.set_updated_at();
drop trigger if exists second_brain_saved_outputs_set_updated_at on public.second_brain_saved_outputs;
create trigger second_brain_saved_outputs_set_updated_at before update on public.second_brain_saved_outputs
  for each row execute function public.set_updated_at();

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.slack_event_dedup          enable row level security;
alter table public.slack_bot_threads          enable row level security;
alter table public.staged_website_updates     enable row level security;
alter table public.second_brain_saved_outputs enable row level security;
alter table public.second_brain_review_flags  enable row level security;

-- Bot plumbing: service role only.
revoke all on public.slack_event_dedup from anon, authenticated;
revoke all on public.slack_bot_threads from anon, authenticated;

-- Director queues: no anon access; directors read + update (e.g. from the dashboard later).
revoke all on public.staged_website_updates     from anon;
revoke all on public.second_brain_saved_outputs from anon;
revoke all on public.second_brain_review_flags  from anon;

drop policy if exists staged_website_updates_director_select on public.staged_website_updates;
create policy staged_website_updates_director_select on public.staged_website_updates
  for select to authenticated using (public.is_director());
drop policy if exists staged_website_updates_director_update on public.staged_website_updates;
create policy staged_website_updates_director_update on public.staged_website_updates
  for update to authenticated using (public.is_director()) with check (public.is_director());

drop policy if exists second_brain_saved_outputs_director_select on public.second_brain_saved_outputs;
create policy second_brain_saved_outputs_director_select on public.second_brain_saved_outputs
  for select to authenticated using (public.is_director());
drop policy if exists second_brain_saved_outputs_director_update on public.second_brain_saved_outputs;
create policy second_brain_saved_outputs_director_update on public.second_brain_saved_outputs
  for update to authenticated using (public.is_director()) with check (public.is_director());

drop policy if exists second_brain_review_flags_director_select on public.second_brain_review_flags;
create policy second_brain_review_flags_director_select on public.second_brain_review_flags
  for select to authenticated using (public.is_director());
drop policy if exists second_brain_review_flags_director_update on public.second_brain_review_flags;
create policy second_brain_review_flags_director_update on public.second_brain_review_flags
  for update to authenticated using (public.is_director()) with check (public.is_director());
