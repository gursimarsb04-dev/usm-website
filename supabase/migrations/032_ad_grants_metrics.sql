-- 032: marketing numbers for /portal/dashboards/marketing, and the record of changes made in /portal/drafts.
--
--   1. content_post_changes: every change made in /portal/drafts, written before Notion is touched.
--      It is the audit trail, the per-post lock, and the record of which copy a Sikhi reviewer
--      approved. Holds full copy, so only directors and (for gated posts) Sikhi reviewers read it.
--      finish_content_post_change() then logs a short line in activity and, for approve and request
--      changes, a decided approvals row (new kind 'content_post'); nothing here waits in Review.
--   2. ad_grants_metrics: Google Ad Grants numbers typed in from an audit, with their source and
--      as-of date. No API feeds this table yet; a new month is one insert.
--   3. Five SQL metrics (verbatim copies of metrics/sql/*.sql).
--   4. Metrics with audience 'director' are now readable by directors only (tables and agent tools).
--      021 and 026 let every staff member read them.
--   5. mark_staged_update_live(): closes an approved Slack website update and records who did it.
--
-- Safe to re-run.

-- ── 1. Post changes ────────────────────────────────────────────────────────
alter table public.approvals drop constraint if exists approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in (
  'site_edit', 'content_change', 'staged_update',
  'record_merge', 'record_change', 'dashboard', 'metric', 'grant_stage', 'email_draft', 'skill_change', 'task_create',
  'content_post'
));

create table if not exists public.content_post_changes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.orgs(id) on delete cascade,
  post_id     uuid not null,                       -- Notion page id
  actor_id    uuid not null references public.profiles(id) on delete restrict,
  action      text not null check (action ~ '^[a-z_]{2,40}$'),
  -- started: written before Notion is changed. unconfirmed: Notion may or may not have saved it.
  state       text not null default 'started' check (state in ('started', 'done', 'failed', 'unconfirmed')),
  summary     text check (char_length(summary) <= 400),   -- 'approved "Title"', no copy or note
  title       text,
  platform    text,
  url         text,
  drafted_by  text,
  from_status text,
  to_status   text,
  gated       boolean not null default false,             -- needs Sikhi review
  sikhi_ok    boolean not null default false,             -- copy_after was approved or written by a Sikhi reviewer
  copy_before text,
  copy_after  text,
  note        text check (char_length(note) <= 1000),
  error       text,
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists content_post_changes_post_idx on public.content_post_changes (post_id, created_at desc);
create index if not exists content_post_changes_recent_idx on public.content_post_changes (created_at desc);
-- One change at a time per post: a second one is refused until the first finishes.
create unique index if not exists content_post_changes_one_open
  on public.content_post_changes (post_id) where state = 'started';

alter table public.content_post_changes enable row level security;
drop policy if exists org_isolation on public.content_post_changes;
create policy org_isolation on public.content_post_changes as restrictive for all to authenticated
  using (org_id = public.current_org()) with check (org_id = public.current_org());
drop policy if exists content_post_changes_director_read on public.content_post_changes;
create policy content_post_changes_director_read on public.content_post_changes for select using (public.is_director());
drop policy if exists content_post_changes_reviewer_read on public.content_post_changes;
create policy content_post_changes_reviewer_read on public.content_post_changes for select
  using (gated and exists (select 1 from public.approval_reviewers r
                            where r.org_id = content_post_changes.org_id and r.profile_id = auth.uid() and r.role = 'sikhi'));
revoke all on public.content_post_changes from anon;
revoke insert, update, delete on public.content_post_changes from authenticated;   -- usm-marketing writes it

-- Closes a change and writes the shared logs in one transaction. Calling it twice is harmless.
create or replace function public.finish_content_post_change(p_id uuid, p_state text, p_error text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.content_post_changes;
  v_name text;
begin
  if p_state not in ('done', 'failed', 'unconfirmed') then raise exception 'unknown state' using errcode = '22023'; end if;
  update public.content_post_changes set state = p_state, error = left(p_error, 500), finished_at = now()
   where id = p_id and state = 'started' returning * into c;
  if not found or p_state <> 'done' then return; end if;

  select coalesce(full_name, 'Someone') into v_name from public.profiles where id = c.actor_id;
  insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload, actor_id)
  values (c.org_id, 'content_post', c.post_id, c.action, v_name || ' ' || c.summary,
          jsonb_build_object('change_id', c.id, 'from', c.from_status, 'to', c.to_status), c.actor_id);
  if c.action in ('approve', 'request_changes') then
    insert into public.approvals (org_id, kind, target_ref, payload, diff, requested_by, reviewer_role,
                                  sikhi_signed_off_by, sikhi_signed_off_at, status, decided_by, decided_at)
    values (c.org_id, 'content_post', jsonb_build_object('table', 'notion_content_calendar', 'id', c.post_id::text),
            jsonb_build_object('title', c.title, 'platform', c.platform, 'url', c.url, 'note', c.note,
                               'summary', left(concat_ws(': ', nullif(c.platform, ''), c.title), 300)),
            jsonb_build_object('after', c.copy_after), coalesce(nullif(c.drafted_by, ''), 'Content Calendar'),
            case when c.gated then 'sikhi' else 'director' end,
            case when c.gated and c.sikhi_ok then c.actor_id end, case when c.gated and c.sikhi_ok then now() end,
            case c.action when 'approve' then 'applied' else 'rejected' end, c.actor_id::text, now());
  end if;
end;
$$;
revoke execute on function public.finish_content_post_change(uuid, text, text) from public, anon, authenticated;
grant execute on function public.finish_content_post_change(uuid, text, text) to service_role;

-- ── 2. Google Ad Grants ────────────────────────────────────────────────────
create table if not exists public.ad_grants_metrics (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.orgs(id) on delete cascade,
  kind         text not null check (kind in ('month', 'rolling_30d')),
  period_start date not null,
  period_end   date not null,
  clicks       int check (clicks >= 0),
  impressions  int check (impressions >= 0),
  ctr          numeric generated always as (round(clicks * 100.0 / nullif(impressions, 0), 2)) stored,
  spend_usd    numeric(12, 2) check (spend_usd >= 0),
  conversions  int check (conversions >= 0),
  source       text not null check (char_length(source) between 3 and 300),
  as_of        date not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (org_id, kind, period_start),
  check (period_end >= period_start),
  check (clicks <= impressions),
  check (kind <> 'month' or extract(day from period_start) = 1)
);

drop trigger if exists ad_grants_metrics_updated_at on public.ad_grants_metrics;
create trigger ad_grants_metrics_updated_at before update on public.ad_grants_metrics
  for each row execute function public.set_updated_at();

alter table public.ad_grants_metrics enable row level security;
drop policy if exists org_isolation on public.ad_grants_metrics;
create policy org_isolation on public.ad_grants_metrics as restrictive for all to authenticated
  using (org_id = public.current_org()) with check (org_id = public.current_org());
drop policy if exists ad_grants_metrics_director_all on public.ad_grants_metrics;
create policy ad_grants_metrics_director_all on public.ad_grants_metrics for all
  using (public.is_director()) with check (public.is_director());
revoke all on public.ad_grants_metrics from anon;

-- December covers the 1st to the 18th only. Update that row once the month closes.
insert into public.ad_grants_metrics
  (org_id, kind, period_start, period_end, clicks, impressions, spend_usd, conversions, source, as_of)
values
  (public.usm_org_id(), 'month', '2026-11-01', '2026-11-30', 24, 693, null, null, 'Grok Bot audit of Google Ads account 1404655343, Dec 19 2026', '2026-12-19'),
  (public.usm_org_id(), 'month', '2026-12-01', '2026-12-18', 4, 113, null, null, 'Grok Bot audit of Google Ads account 1404655343, Dec 19 2026', '2026-12-19'),
  (public.usm_org_id(), 'rolling_30d', '2026-11-19', '2026-12-18', null, null, 19.61, 0, 'Grok Bot audit of Google Ads account 1404655343, Dec 19 2026', '2026-12-19')
on conflict (org_id, kind, period_start) do nothing;

-- ── 3. Metrics (copied verbatim from metrics/sql/*.sql) ─────────────────────
create or replace view public.metric_email_signups as
  with s as (
    select split_part(coalesce(nullif(trim(source), ''), 'unknown'), ':', 1) as source,
           (created_at at time zone 'America/New_York')::date as day
      from public.newsletter_subscribers
     where created_at is not null
  ), months as (
    -- Every month since the first signup (12 at most), so a month with no signups is a real 0.
    select m::date as first_day
      from generate_series(
             greatest(date_trunc('month', (select min(day) from s)::timestamp),
                      date_trunc('month', now() at time zone 'America/New_York') - interval '11 months'),
             date_trunc('month', now() at time zone 'America/New_York'), interval '1 month') m
  ), counts as (
    select 'all'::text as period, '{}'::jsonb as dims, count(*) as n from s
    union all
    select 'all', jsonb_build_object('source', source), count(*) from s group by source
    union all
    select 'last-30d', '{}'::jsonb, count(*) from s where day > (now() at time zone 'America/New_York')::date - 30
    union all
    select 'last-30d', jsonb_build_object('source', source), count(*) from s
     where day > (now() at time zone 'America/New_York')::date - 30 group by source
    union all
    select to_char(m.first_day, 'YYYY-MM'), '{}'::jsonb, count(s.day)
      from months m left join s on date_trunc('month', s.day) = m.first_day group by m.first_day
    union all
    select to_char(m.first_day, 'YYYY-MM'), jsonb_build_object('source', s.source), count(*)
      from months m join s on date_trunc('month', s.day) = m.first_day group by m.first_day, s.source
  )
  select period, dims, n::numeric as value,
         jsonb_build_object('table', 'newsletter_subscribers', 'source', 'Website signup forms') as source_ref
    from counts;

create or replace view public.metric_event_registrations as
  with r as (
    select event_slug, payment_status, payment_status in ('paid', 'free') as confirmed,
           (created_at at time zone 'America/New_York')::date as day
      from public.registrations
  ), counts as (
    select 'all'::text as period, '{}'::jsonb as dims, count(*) filter (where confirmed) as n from r
    union all
    select 'last-30d', '{}'::jsonb, count(*) filter (where confirmed) from r
     where day > (now() at time zone 'America/New_York')::date - 30
    union all
    select 'all', jsonb_build_object('event_slug', event_slug), count(*) filter (where confirmed) from r group by event_slug
    union all
    select 'all', jsonb_build_object('payment_status', payment_status), count(*) from r group by payment_status
  )
  select period, dims, n::numeric as value,
         jsonb_build_object('table', 'registrations', 'source', 'Website event registration',
                            'rule', 'confirmed means paid or free; pending is an unfinished checkout') as source_ref
    from counts;

create or replace view public.metric_ad_grants_ctr as
  select to_char(period_start, 'YYYY-MM') as period, '{}'::jsonb as dims, ctr as value,
         jsonb_build_object('table', 'ad_grants_metrics', 'source', source, 'as_of', as_of,
                            'rule', to_char(period_start, 'FMMon FMDD') || ' to ' || to_char(period_end, 'FMMon FMDD, YYYY')
                                    || ': ' || clicks || ' clicks / ' || impressions || ' impressions') as source_ref
    from public.ad_grants_metrics
   where org_id = public.usm_org_id() and kind = 'month' and ctr is not null;

create or replace view public.metric_ad_grants_spend_30d as
  select 'last-30d'::text as period, '{}'::jsonb as dims, spend_usd::numeric as value,
         jsonb_build_object('table', 'ad_grants_metrics', 'source', source, 'as_of', as_of,
                            'rule', '30 days ending ' || to_char(period_end, 'FMMon FMDD, YYYY')) as source_ref
    from public.ad_grants_metrics
   where org_id = public.usm_org_id() and kind = 'rolling_30d' and spend_usd is not null
   order by period_end desc limit 1;

create or replace view public.metric_ad_grants_conversions_30d as
  select 'last-30d'::text as period, '{}'::jsonb as dims, conversions::numeric as value,
         jsonb_build_object('table', 'ad_grants_metrics', 'source', source, 'as_of', as_of,
                            'rule', '30 days ending ' || to_char(period_end, 'FMMon FMDD, YYYY')) as source_ref
    from public.ad_grants_metrics
   where org_id = public.usm_org_id() and kind = 'rolling_30d' and conversions is not null
   order by period_end desc limit 1;

insert into public.metric_definitions
  (key, label, description, unit, source_kind, sql_view, source_key, grain, audience, public_safe, status, freshness_hours)
values
  ('email_signups', 'Website email signups', 'Website signups (newsletter_subscribers): all time, last 30 days and by month, in total and by form (the part of source before the colon).', 'count', 'sql', 'metric_email_signups', null, 'all', 'director', false, 'approved', 2),
  ('event_registrations', 'Event registrations', 'Website registrations: confirmed (paid or free) in total and per event, plus a count per payment status.', 'count', 'sql', 'metric_event_registrations', null, 'all', 'director', false, 'approved', 2),
  ('ad_grants_ctr', 'Google Ad Grants click-through rate', 'Clicks divided by impressions per month, in percent, from ad_grants_metrics. Google asks Ad Grants accounts for at least 5% a month.', 'percent', 'sql', 'metric_ad_grants_ctr', null, 'all', 'director', false, 'approved', 840),
  ('ad_grants_spend_30d', 'Google Ad Grants spend, 30 days', 'Ad spend over the latest 30-day window in ad_grants_metrics.', 'usd', 'sql', 'metric_ad_grants_spend_30d', null, 'all', 'director', false, 'approved', 840),
  ('ad_grants_conversions_30d', 'Google Ad Grants conversions, 30 days', 'Conversions over the latest 30-day window in ad_grants_metrics.', 'count', 'sql', 'metric_ad_grants_conversions_30d', null, 'all', 'director', false, 'approved', 840)
on conflict (org_id, key) do nothing;

revoke all on public.metric_email_signups, public.metric_event_registrations, public.metric_ad_grants_ctr,
  public.metric_ad_grants_spend_30d, public.metric_ad_grants_conversions_30d from public, anon, authenticated;

-- ── 4. Director metrics are for directors ───────────────────────────────────
create or replace function public.can_see_metric(p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_director() or (public.is_staff() and p_audience <> 'director')
$$;

drop policy if exists metric_definitions_staff_read on public.metric_definitions;
create policy metric_definitions_staff_read on public.metric_definitions for select using (public.can_see_metric(audience));
drop policy if exists metric_snapshots_staff_read on public.metric_snapshots;
create policy metric_snapshots_staff_read on public.metric_snapshots for select
  using (exists (select 1 from public.metric_definitions d
                  where d.org_id = metric_snapshots.org_id and d.key = metric_snapshots.metric_key and public.can_see_metric(d.audience)));
-- These two repeat values (a verified figure, the last figure an alert saw).
drop policy if exists metric_verifications_staff_read on public.metric_verifications;
create policy metric_verifications_staff_read on public.metric_verifications for select
  using (exists (select 1 from public.metric_definitions d
                  where d.org_id = metric_verifications.org_id and d.key = metric_verifications.metric_key and public.can_see_metric(d.audience)));
drop policy if exists alert_rules_staff_read on public.alert_rules;
create policy alert_rules_staff_read on public.alert_rules for select
  using (exists (select 1 from public.metric_definitions d
                  where d.org_id = alert_rules.org_id and d.key = alert_rules.metric_key and public.can_see_metric(d.audience)));

-- The agent's two metric tools (026) with the same rule, and as_of read from source_ref when the
-- number was typed in by hand. agent_tool sends both here instead of to agent_tool_exec.
create or replace function public.agent_tool_metrics(p_tool text, p_args jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ssa uuid := public.my_ssa();
  v_res jsonb;
begin
  if p_tool = 'list_metrics' then
    select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'label', d.label, 'unit', d.unit, 'description', d.description,
                                                 'status', d.status) order by d.key), '[]')
      into v_res
      from public.metric_definitions d
     where d.org_id = public.current_org()   -- security definer skips the org_isolation policy
       and (public.can_see_metric(d.audience)
            or (v_ssa is not null and d.status = 'approved' and d.audience in ('ssa', 'public')));
    return jsonb_build_object('metrics', v_res);
  end if;

  select jsonb_build_object('key', d.key, 'label', d.label, 'unit', d.unit, 'description', d.description, 'status', d.status,
                            'freshness_hours', d.freshness_hours,
                            'snapshots', coalesce((
      select jsonb_agg(jsonb_build_object('period', s.period, 'dims', s.dims, 'value', s.value, 'as_of', s.as_of,
                                          'stale', s.as_of < now() - make_interval(hours => coalesce(d.freshness_hours, 24)),
                                          'source', s.source_ref) order by s.period, s.dims::text)
        from (select s.*, coalesce((s.source_ref ->> 'as_of')::date::timestamptz, s.computed_at) as as_of
                from public.metric_snapshots s
               where s.metric_key = d.key and s.org_id = d.org_id
                 and (p_args ->> 'period' is null or s.period = p_args ->> 'period')
                 and (public.is_staff() or s.dims ->> 'ssa_id' = v_ssa::text)
               order by s.computed_at desc limit 40) s), '[]'::jsonb))
    into v_res
    from public.metric_definitions d
   where d.key = p_args ->> 'key' and d.org_id = public.current_org()
     and (public.can_see_metric(d.audience) or (v_ssa is not null and d.status = 'approved' and d.audience in ('ssa', 'public')));
  if v_res is null then raise exception 'unknown metric' using errcode = 'P0002'; end if;
  return v_res;
end;
$$;
revoke execute on function public.agent_tool_metrics(text, jsonb) from public, anon, authenticated;

-- agent_tool is 027's, with one added branch.
create or replace function public.agent_tool(p_actor uuid, p_run uuid, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_pol public.agent_policies;
  v_used int;
  v_prev text := current_setting('request.jwt.claim.sub', true);
  v_res jsonb;
  v_err text;
  v_appr uuid;
begin
  select role into v_role from public.profiles where id = p_actor;
  select * into v_pol from public.agent_policies where org_id = '00000000-0000-4000-8000-000000000001' and tool = p_tool;

  if v_role is null then
    v_err := 'unknown user';
  elsif v_pol.tool is null then
    v_err := 'unknown tool';
  elsif v_pol.mode = 'off' or not (v_role = any(v_pol.roles)) then
    v_err := 'This tool is turned off for you by USM''s agent policy.';
  elsif v_pol.daily_limit is not null then
    select count(*) into v_used from public.agent_tool_calls
     where profile_id = p_actor and tool = p_tool and ok and created_at >= now() - interval '1 day';
    if v_used >= v_pol.daily_limit then v_err := 'Daily limit reached for ' || p_tool || '.'; end if;
  end if;

  if v_err is null and v_pol.kind = 'external' then
    v_res := jsonb_build_object('allowed', true);
  elsif v_err is null then
    perform set_config('request.jwt.claim.sub', p_actor::text, true);
    begin
      if p_tool in ('propose_tasks', 'propose_skill_change', 'get_record_summary') then
        v_res := public.agent_tool_exec_more(p_tool, coalesce(p_args, '{}'::jsonb));
      elsif p_tool in ('list_metrics', 'get_metric') then
        v_res := public.agent_tool_metrics(p_tool, coalesce(p_args, '{}'::jsonb));
      else
        v_res := public.agent_tool_exec(p_tool, coalesce(p_args, '{}'::jsonb));
      end if;
      v_appr := nullif(v_res ->> 'approval_id', '')::uuid;
    exception when others then
      v_err := sqlerrm;
    end;
    perform set_config('request.jwt.claim.sub', coalesce(v_prev, ''), true);
  end if;

  insert into public.agent_tool_calls (run_id, profile_id, tool, kind, ok, error, approval_id)
  values (case when exists (select 1 from public.agent_runs where id = p_run) then p_run end,
          case when v_role is null then null else p_actor end, left(p_tool, 60), v_pol.kind, v_err is null, left(v_err, 500), v_appr);
  if p_run is not null then
    update public.agent_runs
       set tool_count = tool_count + 1,
           approval_ids = case when v_appr is null then approval_ids else approval_ids || v_appr end
     where id = p_run;
  end if;

  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  return v_res;
end;
$$;
revoke execute on function public.agent_tool(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.agent_tool(uuid, uuid, text, jsonb) to service_role;

-- ── 5. Mark a Slack website update as live ─────────────────────────────────
create or replace function public.mark_staged_update_live(p_approval uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.approvals;
begin
  if not public.is_director() then raise exception 'only a director can do this' using errcode = '42501'; end if;
  select * into r from public.approvals where id = p_approval and org_id = public.current_org() for update;
  -- Rows with a target_table are published by publish_staged_website_update (018), not by hand.
  if not found or r.kind <> 'staged_update' or r.status <> 'approved' or r.payload ->> 'target_table' is not null then
    raise exception 'this update is not waiting to go live' using errcode = '22023';
  end if;
  -- The 021 triggers block a missing Sikhi sign-off and move the approval to applied.
  update public.staged_website_updates set status = 'published', published_at = now()
   where id = (r.target_ref ->> 'id')::uuid and status = 'approved_queued';
  if not found then raise exception 'this update is not waiting to go live' using errcode = '22023'; end if;
  update public.approvals set applied_ref = jsonb_build_object('table', 'staged_website_updates', 'id', r.target_ref ->> 'id',
                                                               'applied_at', now(), 'published_by', auth.uid())
   where id = p_approval;
  insert into public.activity (org_id, subject_type, subject_id, verb, summary, payload, actor_id)
  values (r.org_id, 'staged_update', (r.target_ref ->> 'id')::uuid, 'marked_live',
          left('marked a website update as live: ' || concat_ws(' ', r.payload ->> 'page', r.payload ->> 'section'), 400),
          jsonb_build_object('approval_id', r.id), auth.uid());
end;
$$;
revoke execute on function public.mark_staged_update_live(uuid) from public, anon;
grant execute on function public.mark_staged_update_live(uuid) to authenticated;

select public.refresh_sql_metric_snapshots();
