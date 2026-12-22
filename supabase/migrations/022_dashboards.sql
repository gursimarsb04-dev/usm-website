-- 022: dashboards as data, metric verification, chapter-scoped metrics, two more metrics.
--
-- Every dashboard (director ops, chapter view, public impact, and later custom and
-- agent-built ones) is a spec drawn by one renderer (src/components/dashboard/
-- DashboardRenderer.tsx). Built-in specs live in code (src/lib/dashboards/);
-- this table holds the ones people or the agent create, plus overrides.
-- Widgets name a metric_key, never SQL.
--
-- Safe to re-run.

-- ── 1. Dashboards ──────────────────────────────────────────────────────────
create table if not exists public.dashboards (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  slug        text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  title       text not null check (char_length(title) <= 120),
  description text,
  audience    text not null default 'director' check (audience in ('director', 'staff', 'ssa', 'public', 'funder')),
  scope       text not null default 'org' check (scope in ('org', 'chapter')),
  ssa_id      uuid references public.ssas(id) on delete cascade,
  spec        jsonb not null,
  status      text not null default 'draft' check (status in ('draft', 'pending', 'published', 'archived')),
  created_by  text not null default 'human' check (created_by in ('human', 'template', 'agent')),
  owner_id    uuid references public.profiles(id) on delete set null,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, slug),
  check (scope <> 'chapter' or ssa_id is not null)
);

drop trigger if exists dashboards_updated_at on public.dashboards;
create trigger dashboards_updated_at before update on public.dashboards
  for each row execute function public.set_updated_at();

-- ── 2. Verified badge ──────────────────────────────────────────────────────
-- A director signs off a metric for a period ("Verified" on every panel showing it).
create table if not exists public.metric_verifications (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  metric_key  text not null,
  period      text not null,
  value       numeric,
  note        text,
  verified_by uuid references public.profiles(id) on delete set null default auth.uid(),
  verified_at timestamptz not null default now(),
  unique (org_id, metric_key, period),
  foreign key (org_id, metric_key) references public.metric_definitions (org_id, key) on delete cascade
);

-- ── 3. Metrics: chapter health (per chapter) and donations by month ─────────
create or replace view public.metric_chapter_health as
  with base as (
    select s.id as ssa_id,
           (select count(*) from public.events e
             where e.ssa_id = s.id and e.starts_at >= now() - interval '90 days' and e.starts_at <= now()
               and coalesce(e.status, 'approved') <> 'rejected') as events_90d,
           (select w.member_count from public.wrapped_submissions w
             where w.ssa_id = s.id and w.member_count is not null
             order by w.school_year desc limit 1) as member_count,
           (select count(*) from public.support_requests r where r.ssa_id = s.id) as help_total,
           (select count(*) from public.support_requests r where r.ssa_id = s.id and r.status <> 'new') as help_handled
      from public.ssas s
     where coalesce(s.is_current, true)
  ), parts as (
    select ssa_id, events_90d, member_count, help_total, help_handled,
           least(events_90d / 3.0, 1) * 40 as p_events,
           case when member_count is null then null else least(member_count / 25.0, 1) * 30 end as p_members,
           case when help_total > 0 then least(help_handled::numeric / help_total, 1) * 30 end as p_resp
      from base
  ), scored as (
    select *, 40 + case when p_members is null then 0 else 30 end + case when p_resp is null then 0 else 30 end as available,
           p_events + coalesce(p_members, 0) + coalesce(p_resp, 0) as earned
      from parts
  )
  select 'last-90d'::text as period, jsonb_build_object('ssa_id', ssa_id::text) as dims,
         round(earned / available * 100)::numeric as value,
         jsonb_build_object('tables', jsonb_build_array('events', 'wrapped_submissions', 'support_requests'),
                            'events_90d', events_90d, 'member_count', member_count,
                            'help_total', help_total, 'help_handled', help_handled, 'coverage', available) as source_ref
    from scored
  union all
  select 'last-90d', '{}'::jsonb, round(avg(earned / available * 100))::numeric,
         jsonb_build_object('chapters', count(*), 'rule', 'average of chapter scores; docs/SSA_HEALTH.md')
    from scored;

create or replace view public.metric_donations_by_month as
  select to_char(date_trunc('month', g.gift_date), 'YYYY-MM') as period, '{}'::jsonb as dims,
         sum(g.amount)::numeric as value,
         jsonb_build_object('table', 'gifts', 'gifts', count(*)) as source_ref
    from public.gifts g
   where not g.is_example and g.gift_date >= (date_trunc('month', current_date) - interval '23 months')::date
   group by 1;

insert into public.metric_definitions
  (key, label, description, unit, source_kind, sql_view, source_key, grain, audience, public_safe, status, freshness_hours)
values
  ('chapter_health', 'Chapter health', 'Score 0-100 per chapter from events in the last 90 days, members (latest Wrapped) and help-request responsiveness; total row is the average. See docs/SSA_HEALTH.md.', 'score', 'sql', 'metric_chapter_health', null, 'all', 'ssa', false, 'approved', 2),
  ('donations_by_month', 'Donations by month', 'Sum of non-example gifts per calendar month, last 24 months.', 'usd', 'sql', 'metric_donations_by_month', null, 'month', 'director', false, 'approved', 2)
on conflict (org_id, key) do nothing;

-- ── 4. RLS ─────────────────────────────────────────────────────────────────
alter table public.dashboards enable row level security;
alter table public.metric_verifications enable row level security;

drop policy if exists dashboards_director_all on public.dashboards;
create policy dashboards_director_all on public.dashboards for all
  using (public.is_director()) with check (public.is_director());
drop policy if exists dashboards_staff_read on public.dashboards;
create policy dashboards_staff_read on public.dashboards for select
  using (public.is_staff() and status = 'published');
drop policy if exists dashboards_owner_read on public.dashboards;
create policy dashboards_owner_read on public.dashboards for select using (owner_id = auth.uid());
drop policy if exists dashboards_chapter_read on public.dashboards;
create policy dashboards_chapter_read on public.dashboards for select
  using (status = 'published' and scope = 'chapter' and ssa_id = public.my_ssa());

drop policy if exists metric_verifications_director_all on public.metric_verifications;
create policy metric_verifications_director_all on public.metric_verifications for all
  using (public.is_director()) with check (public.is_director());
drop policy if exists metric_verifications_staff_read on public.metric_verifications;
create policy metric_verifications_staff_read on public.metric_verifications for select using (public.is_staff());

-- Chapter leaders read their own chapter's rows of chapter-audience metrics,
-- and the definitions of those metrics (labels, units, freshness).
drop policy if exists metric_snapshots_chapter_read on public.metric_snapshots;
create policy metric_snapshots_chapter_read on public.metric_snapshots for select
  using (
    public.my_ssa() is not null
    and dims ->> 'ssa_id' = public.my_ssa()::text
    and exists (select 1 from public.metric_definitions d
                 where d.org_id = metric_snapshots.org_id and d.key = metric_snapshots.metric_key
                   and d.status = 'approved' and d.audience in ('ssa', 'public'))
  );
drop policy if exists metric_definitions_chapter_read on public.metric_definitions;
create policy metric_definitions_chapter_read on public.metric_definitions for select
  using (public.my_ssa() is not null and status = 'approved' and audience in ('ssa', 'public'));

revoke all on public.metric_chapter_health, public.metric_donations_by_month from public, anon, authenticated;

select public.refresh_sql_metric_snapshots();
