-- 029: scheduled automations for the Second Brain Notion sync and the #marketing agent.
-- Independent of 021-028 (not applied in production yet). Safe to re-run.
-- Uses the same Vault secrets as invoke_slack_rhythm (019): project_url, cron_secret.

create table if not exists public.automation_state (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_runs (
  id          uuid primary key default gen_random_uuid(),
  fn          text not null,
  job         text not null,
  status      text not null,            -- running | ok | error
  detail      jsonb,
  error       text,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists automation_runs_fn_job_idx on public.automation_runs (fn, job, started_at desc);

-- Service role only: RLS on, no policies.
alter table public.automation_state enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automation_state from anon, authenticated;
revoke all on public.automation_runs from anon, authenticated;

create or replace function public.invoke_automation(p_fn text, p_job text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if p_fn not in ('second-brain-notion-sync', 'usm-marketing') then
    raise notice 'invoke_automation: unknown function %', p_fn;
    return;
  end if;
  if p_job !~ '^[a-z_]{1,40}$' then
    raise notice 'invoke_automation: bad job %', p_job;
    return;
  end if;

  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'project_url' limit 1;
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  if coalesce(btrim(v_url), '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'invoke_automation: Vault secret project_url or cron_secret missing';
    return;
  end if;

  perform net.http_post(
    url                  := rtrim(btrim(v_url), '/') || '/functions/v1/' || p_fn || '?job=' || p_job,
    body                 := jsonb_build_object('job', p_job),
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 150000
  );
end;
$$;

revoke execute on function public.invoke_automation(text, text) from public, anon, authenticated;

-- Schedules (UTC). Pacific = UTC-8 in winter.
do $$
begin
  perform cron.unschedule(jobname) from cron.job
   where jobname in ('second_brain_notion_sync', 'marketing_weekly_pulse', 'marketing_daily_queue', 'marketing_newsletter_draft');
  perform cron.schedule('second_brain_notion_sync', '*/5 * * * *', -- incremental; idle runs take seconds
    $c$select public.invoke_automation('second-brain-notion-sync', 'sync')$c$);
  perform cron.schedule('marketing_weekly_pulse', '0 17 * * 1',
    $c$select public.invoke_automation('usm-marketing', 'weekly_pulse')$c$);
  perform cron.schedule('marketing_daily_queue', '0 15 * * 1-5',
    $c$select public.invoke_automation('usm-marketing', 'daily_queue')$c$);
  -- Mondays 10:00 PT; the function only drafts on the first Monday of the month.
  perform cron.schedule('marketing_newsletter_draft', '0 18 * * 1',
    $c$select public.invoke_automation('usm-marketing', 'newsletter_draft')$c$);
end $$;
