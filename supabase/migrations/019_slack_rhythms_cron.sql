-- 019: Automated Slack rhythms for the USM Second Brain (pg_cron -> pg_net -> Edge Function)
--
-- Three scheduled posts, sent by supabase/functions/second-brain-rhythms:
--   leadership_pulse   Mondays    9:00 AM America/New_York   intake counts, staged updates, Second Brain activity, next 30 days of events
--   event_countdown    daily      9:00 AM America/New_York   30 / 14 / 7 / 3 / 1 days before each upcoming event, once per milestone
--   freshness_sweeper  Wednesdays 10:00 AM America/New_York  Unknown-currency sources, open review flags, Current sources older than 180 days
--
-- pg_cron runs in UTC, so every job is scheduled at BOTH UTC hours that can be 9 AM (or 10 AM) in New York
-- (EDT = UTC-4, EST = UTC-5). The Edge Function checks the New York wall clock and only the run inside the
-- window posts; the other one returns "skipped". The unique index on slack_rhythm_runs(run_key) where
-- status = 'sent' guarantees one post per run key even if a run is retried.
--
-- Additive and idempotent: creates one table and one function, and (re)schedules three named cron jobs.
-- It touches no existing table. Safe to re-run.
-- Slack posts carry counts and categories only: no names, emails, phones, addresses, dietary or emergency info.

-- ── 1. Run log + dedup ──────────────────────────────────────────────────────
create table if not exists public.slack_rhythm_runs (
  id               uuid primary key default gen_random_uuid(),
  job              text not null check (job in ('leadership_pulse', 'event_countdown', 'freshness_sweeper')),
  run_key          text not null,
  status           text not null default 'started' check (status in ('started', 'sent', 'skipped', 'dry_run', 'error')),
  dry_run          boolean not null default false,
  slack_channel    text,
  slack_message_ts text,
  detail           jsonb not null default '{}'::jsonb,
  error            text,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz
);

-- One successful post per run key (e.g. leadership_pulse:2027-01-04, event_countdown:<event id>:7d).
create unique index if not exists slack_rhythm_runs_sent_key
  on public.slack_rhythm_runs (run_key) where status = 'sent';
create index if not exists slack_rhythm_runs_job_idx
  on public.slack_rhythm_runs (job, started_at desc);

comment on table public.slack_rhythm_runs is
  'Audit + dedup log for second-brain-rhythms. Written by the Edge Function with the service role only.';

alter table public.slack_rhythm_runs enable row level security;
revoke all on public.slack_rhythm_runs from anon, authenticated;
-- No policies: only the service role (which bypasses RLS) reads or writes this table.

-- ── 2. Cron -> Edge Function bridge ─────────────────────────────────────────
-- Reads the project URL and the shared cron secret from Supabase Vault and fires an async HTTP POST
-- with pg_net. If a Vault entry, Vault itself or pg_net is missing, it raises a NOTICE and returns
-- without error, so a half-configured project never makes cron fail loudly.
create or replace function public.invoke_slack_rhythm(p_job text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if p_job is null or p_job not in ('leadership_pulse', 'event_countdown', 'freshness_sweeper') then
    raise notice 'invoke_slack_rhythm: unknown job %', p_job;
    return;
  end if;

  begin
    select ds.decrypted_secret into v_url
      from vault.decrypted_secrets ds where ds.name = 'project_url' limit 1;
    select ds.decrypted_secret into v_secret
      from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  exception when others then
    raise notice 'invoke_slack_rhythm: cannot read Vault (%): %', sqlstate, sqlerrm;
    return;
  end;

  if coalesce(btrim(v_url), '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'invoke_slack_rhythm: Vault secret project_url or cron_secret is missing; skipping %', p_job;
    return;
  end if;

  begin
    perform net.http_post(
      url                  := rtrim(btrim(v_url), '/') || '/functions/v1/second-brain-rhythms?job=' || p_job,
      body                 := jsonb_build_object('job', p_job),
      headers              := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      timeout_milliseconds := 55000
    );
  exception when others then
    raise notice 'invoke_slack_rhythm: net.http_post failed (%): %', sqlstate, sqlerrm;
    return;
  end;
end;
$$;

revoke all on function public.invoke_slack_rhythm(text) from public, anon, authenticated;
grant execute on function public.invoke_slack_rhythm(text) to service_role;

comment on function public.invoke_slack_rhythm(text) is
  'Called by pg_cron. POSTs to the second-brain-rhythms Edge Function with the x-cron-secret header from Vault.';

-- ── 3. Schedules (only when pg_cron and pg_net are installed) ───────────────
do $$
declare
  r record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice '019: pg_cron and/or pg_net not installed; skipping cron schedules. Enable both, then re-run this migration.';
    return;
  end if;

  for r in
    select jobid from cron.job
     where jobname in ('slack_rhythm_leadership_pulse', 'slack_rhythm_event_countdown', 'slack_rhythm_freshness_sweeper')
  loop
    perform cron.unschedule(r.jobid);
  end loop;

  -- Monday 13:00 + 14:00 UTC  = 9:00 AM New York in EDT / EST
  perform cron.schedule('slack_rhythm_leadership_pulse', '0 13,14 * * 1',
    $cmd$select public.invoke_slack_rhythm('leadership_pulse')$cmd$);
  -- Daily 13:00 + 14:00 UTC   = 9:00 AM New York in EDT / EST
  perform cron.schedule('slack_rhythm_event_countdown', '0 13,14 * * *',
    $cmd$select public.invoke_slack_rhythm('event_countdown')$cmd$);
  -- Wednesday 14:00 + 15:00 UTC = 10:00 AM New York in EDT / EST
  perform cron.schedule('slack_rhythm_freshness_sweeper', '0 14,15 * * 3',
    $cmd$select public.invoke_slack_rhythm('freshness_sweeper')$cmd$);
end $$;

-- ── Deploy checklist (project gbbppehxwtbfmxvjlada) ─────────────────────────
-- Order matters: deploy the function and set its secrets BEFORE the first cron run (the next 13:00 UTC).
--
-- 1. Apply this migration (SQL Editor or `supabase db push`). Re-running it is safe.
-- 2. Function secrets:
--      supabase secrets set CRON_SECRET=<long random string> SLACK_RHYTHMS_CHANNEL_ID=<Slack channel ID>
--    SLACK_BOT_TOKEN is already set for second-brain-slack. If SLACK_RHYTHMS_CHANNEL_ID is unset the function
--    falls back to SLACK_BRAINDUMP_CHANNEL_ID. The bot must be a member of the channel.
-- 3. Deploy (pg_cron calls it without a Supabase JWT):
--      supabase functions deploy second-brain-rhythms --no-verify-jwt
-- 4. Vault entries read by invoke_slack_rhythm (cron_secret must equal CRON_SECRET):
--      select vault.create_secret('https://gbbppehxwtbfmxvjlada.supabase.co', 'project_url');
--      select vault.create_secret('<same value as CRON_SECRET>', 'cron_secret');
--    To rotate: select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<new>');
-- 5. Verify the jobs:
--      select jobname, schedule, command, active from cron.job where jobname like 'slack_rhythm_%';
--    After a run:
--      select * from cron.job_run_details order by start_time desc limit 10;
--      select id, status_code, error_msg from net._http_response order by created desc limit 10;
--      select job, run_key, status, error, started_at from public.slack_rhythm_runs order by started_at desc limit 20;
-- 6. Dry run (builds Block Kit JSON, posts nothing, logs status 'dry_run'):
--      curl -s -X POST 'https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=leadership_pulse&dry_run=true' \
--        -H "x-cron-secret: $CRON_SECRET"
--    Repeat for job=event_countdown and job=freshness_sweeper. Add &force=true to post for real outside the window.
-- Rollback: select cron.unschedule(jobname) from cron.job where jobname like 'slack_rhythm_%';
