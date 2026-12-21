-- 020: Grants command, Phase 1 (#grants Slack cards, Notion grants sync, grants rhythms)
--
-- Additive and idempotent. Safe to re-run.
--   1. public.grants gets Notion-sync and Slack columns. A partial unique index on notion_page_id lets
--      second-brain-grants-sync upsert on the Notion page.
--   2. grant_stage_history gets changed_by_slack_user. move_grant_stage_service() is the service-role twin
--      of move_grant_stage(), for Slack buttons, where auth.uid() is null.
--   3. slack_rhythm_runs and invoke_slack_rhythm() accept two new jobs, grants_deadline_countdown and
--      grants_weekly_digest. Both post only to SLACK_GRANTS_CHANNEL_ID.
--   4. Two new pg_cron jobs. The three 019 jobs are left alone.
-- Nothing here posts to Slack or writes to Notion. Existing rows keep their values.

-- ── 1. grants: Notion sync + Slack columns ──────────────────────────────────
alter table public.grants
  add column if not exists deadline_raw          text,
  add column if not exists deadline_needs_review boolean not null default false,
  add column if not exists notion_url            text,
  add column if not exists notion_status         text,
  add column if not exists notion_kind           text,
  add column if not exists amount_note           text,
  add column if not exists requirements          text,
  add column if not exists source_doc_url        text,
  add column if not exists funder_url            text,
  add column if not exists notion_last_synced_at timestamptz,
  add column if not exists slack_channel         text,
  add column if not exists slack_thread_ts       text,
  add column if not exists pipeline_decision     text,
  add column if not exists is_placeholder        boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'grants_pipeline_decision_check') then
    alter table public.grants
      add constraint grants_pipeline_decision_check
      check (pipeline_decision is null or pipeline_decision in ('added', 'skipped'));
  end if;
end $$;

create unique index if not exists grants_notion_page_id_key
  on public.grants (notion_page_id) where notion_page_id is not null;

comment on column public.grants.deadline_raw is
  'Deadline wording as Notion has it (the Deadline date, or the deadline phrase from Notes, verbatim).';
comment on column public.grants.deadline_needs_review is
  'True when there is no reliable date: rolling, a missing year, or unclear wording. A director confirms.';
comment on column public.grants.is_placeholder is
  'Summary rows (e.g. "Other submitted grants (17 total ...)"). Left out of countdowns, digests and counts.';
comment on column public.grants.notion_last_synced_at is
  'Last Notion sync. If stage_changed_at is later, the portal or Slack moved the stage, and the sync keeps it.';

-- ── 2. Service-role stage moves (Slack) ─────────────────────────────────────
alter table public.grant_stage_history
  add column if not exists changed_by_slack_user text;

create or replace function public.move_grant_stage_service(p_grant_id uuid, p_stage text, p_actor text default null)
returns public.grants
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.grants;
  old_stage text;
begin
  if p_stage is null or p_stage not in (
    'research', 'selected', 'waiting_approval', 'draft_zero', 'consulting_review',
    'submitted', 'awarded', 'declined', 'reporting_due'
  ) then
    raise exception 'invalid grant stage: %', coalesce(p_stage, 'null') using errcode = '22023';
  end if;
  select * into g from public.grants where id = p_grant_id for update;
  if not found then
    raise exception 'grant not found' using errcode = 'P0002';
  end if;
  old_stage := g.stage;
  if old_stage is distinct from p_stage then
    update public.grants set stage = p_stage, stage_changed_at = now()
      where id = p_grant_id returning * into g;
    insert into public.grant_stage_history (grant_id, from_stage, to_stage, changed_by, changed_by_slack_user)
      values (p_grant_id, old_stage, p_stage, null, nullif(btrim(coalesce(p_actor, '')), ''));
  end if;
  return g;
end;
$$;

revoke all on function public.move_grant_stage_service(uuid, text, text) from public, anon, authenticated;
grant execute on function public.move_grant_stage_service(uuid, text, text) to service_role;

-- ── 3. New rhythm jobs ──────────────────────────────────────────────────────
alter table public.slack_rhythm_runs drop constraint if exists slack_rhythm_runs_job_check;
alter table public.slack_rhythm_runs add constraint slack_rhythm_runs_job_check check (job in (
  'leadership_pulse', 'event_countdown', 'freshness_sweeper', 'grants_deadline_countdown', 'grants_weekly_digest'
));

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
  if p_job is null or p_job not in (
    'leadership_pulse', 'event_countdown', 'freshness_sweeper', 'grants_deadline_countdown', 'grants_weekly_digest'
  ) then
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

-- ── 4. Schedules (only when pg_cron and pg_net are installed) ───────────────
do $$
declare
  r record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice '020: pg_cron and/or pg_net not installed; skipping cron schedules. Enable both, then re-run this migration.';
    return;
  end if;

  for r in
    select jobid from cron.job
     where jobname in ('slack_rhythm_grants_deadline_countdown', 'slack_rhythm_grants_weekly_digest')
  loop
    perform cron.unschedule(r.jobid);
  end loop;

  -- Daily 13:00 + 14:00 UTC     = 9:00 AM New York in EDT / EST
  perform cron.schedule('slack_rhythm_grants_deadline_countdown', '0 13,14 * * *',
    $cmd$select public.invoke_slack_rhythm('grants_deadline_countdown')$cmd$);
  -- Monday 14:00 + 15:00 UTC   = 10:00 AM New York in EDT / EST
  perform cron.schedule('slack_rhythm_grants_weekly_digest', '0 14,15 * * 1',
    $cmd$select public.invoke_slack_rhythm('grants_weekly_digest')$cmd$);
end $$;

-- ── Deploy checklist (project gbbppehxwtbfmxvjlada) ─────────────────────────
-- Order matters. Deploy code BEFORE this migration's first cron run (the next 13:00 UTC).
--
-- 1. Apply this migration. Re-running it is safe.
-- 2. Function secrets. SLACK_GRANTS_CHANNEL_ID and CRON_SECRET are already set.
--      supabase secrets set NOTION_API_KEY=<Notion integration token>
--    Share the Notion Grants database AND the Funders & Partners database with that integration.
--    It needs read access and "Update content" (Sync to Notion edits Stage, Status and Deadline).
-- 3. Deploy all three functions. Each reads and writes only through the service role, and all
--    three are called without a Supabase JWT.
--      supabase functions deploy second-brain-grants-sync --no-verify-jwt
--      supabase functions deploy second-brain-rhythms --no-verify-jwt
--      supabase functions deploy second-brain-slack --no-verify-jwt
-- 4. Dry-run the sync, check the plan, then run it for real:
--      curl -s -X POST 'https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-grants-sync?dry_run=true' -H "x-cron-secret: $CRON_SECRET"
--      curl -s -X POST 'https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-grants-sync' -H "x-cron-secret: $CRON_SECRET"
--    Check:
--      select count(*), count(*) filter (where is_placeholder), count(*) filter (where deadline_needs_review) from public.grants;
-- 5. Dry-run the two new jobs (posts nothing):
--      curl -s -X POST 'https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=grants_weekly_digest&dry_run=true' -H "x-cron-secret: $CRON_SECRET"
--      curl -s -X POST 'https://gbbppehxwtbfmxvjlada.supabase.co/functions/v1/second-brain-rhythms?job=grants_deadline_countdown&dry_run=true' -H "x-cron-secret: $CRON_SECRET"
-- 6. Verify the jobs:
--      select jobname, schedule, active from cron.job where jobname like 'slack_rhythm_%';   -- 5 rows
-- 7. Slack app (api.slack.com/apps, @USM Second Brain):
--      App Home: turn on the Home Tab.
--      Event Subscriptions: add the bot event app_home_opened, then reinstall the app if Slack asks.
-- Rollback for the schedules: select cron.unschedule(jobname) from cron.job where jobname like 'slack_rhythm_grants_%';
