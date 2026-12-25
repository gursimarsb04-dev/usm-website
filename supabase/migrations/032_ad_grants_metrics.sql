-- 032: marketing numbers for /portal/dashboards/marketing, and post decisions in the approvals log.
--
--   1. approvals.kind gains 'content_post': the record of a decision made in /portal/drafts
--      (approve, request changes). The post itself lives in Notion; usm-marketing writes these
--      rows already decided, so nothing here ever waits in the Review queue.
--   2. ad_grants_metrics: Google Ad Grants numbers typed in from an audit, with their source and
--      as-of date. No API feeds this table yet; a new month is one insert.
--   3. Five SQL metrics (verbatim copies of metrics/sql/*.sql).
--
-- Safe to re-run.

-- ── 1. Approval kind ───────────────────────────────────────────────────────
alter table public.approvals drop constraint if exists approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in (
  'site_edit', 'content_change', 'staged_update',
  'record_merge', 'record_change', 'dashboard', 'metric', 'grant_stage', 'email_draft', 'skill_change', 'task_create',
  'content_post'
));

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

select public.refresh_sql_metric_snapshots();
