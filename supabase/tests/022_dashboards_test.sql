-- 022: chapter health, donations, chapter-scoped snapshot RLS, dashboards RLS.
delete from public.gifts;
insert into public.donors (id, display_name) values ('d1000000-0000-4000-8000-000000000001', 'Test Donor');
insert into public.gifts (donor_id, amount, gift_date) values
  ('d1000000-0000-4000-8000-000000000001', 100, date_trunc('month', current_date)::date),
  ('d1000000-0000-4000-8000-000000000001', 50,  date_trunc('month', current_date)::date + 1);

-- Chapter one: 3 events in 90 days, 25 members, 1 of 2 help requests handled -> 40 + 30 + 15 = 85.
insert into public.events (ssa_id, title, starts_at) values
  ('51000000-0000-4000-8000-000000000001', 'A', now() - interval '5 days'),
  ('51000000-0000-4000-8000-000000000001', 'B', now() - interval '20 days'),
  ('51000000-0000-4000-8000-000000000001', 'C', now() - interval '60 days'),
  ('51000000-0000-4000-8000-000000000001', 'Old', now() - interval '200 days');
insert into public.wrapped_submissions (ssa_id, school_year, member_count) values ('51000000-0000-4000-8000-000000000001', '2025-26', 30);
insert into public.support_requests (ssa_id, request_type, details, status) values
  ('51000000-0000-4000-8000-000000000001', 'speaker', 'x', 'new'),
  ('51000000-0000-4000-8000-000000000001', 'funding', 'y', 'done');
-- Chapter two: nothing but one event -> only the events part is measurable: 1/3 of 40 over 40 = 33.

insert into public.events (ssa_id, title, starts_at) values ('52000000-0000-4000-8000-000000000001', 'D', now() - interval '1 day');

select public.refresh_sql_metric_snapshots();

select pg_temp.ok((select value from public.metric_snapshots where metric_key = 'chapter_health'
                    and dims = '{"ssa_id": "51000000-0000-4000-8000-000000000001"}') = 85, 'chapter one health = 85');
select pg_temp.ok((select value from public.metric_snapshots where metric_key = 'chapter_health'
                    and dims = '{"ssa_id": "52000000-0000-4000-8000-000000000001"}') = 33, 'chapter two health = 33');
select pg_temp.ok((select value from public.metric_snapshots where metric_key = 'donations_by_month'
                    and period = to_char(current_date, 'YYYY-MM')) = 150, 'donations this month = 150');

-- Leader one sees only their chapter's health row; no director metrics.
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.metric_snapshots) = 1, 'leader sees exactly one snapshot row');
select pg_temp.ok((select dims ->> 'ssa_id' from public.metric_snapshots) = '51000000-0000-4000-8000-000000000001', 'and it is their chapter');
select pg_temp.ok((select count(*) from public.metric_definitions where key = 'donations_by_month') = 0, 'director metric definitions hidden');
select pg_temp.ok((select count(*) from public.metric_definitions where key = 'chapter_health') = 1, 'chapter metric definition visible');
reset role;

-- Dashboards: drafts are director-only; published chapter dashboards only for that chapter.
insert into public.dashboards (slug, title, audience, scope, ssa_id, spec, status) values
  ('one-view', 'One', 'ssa', 'chapter', '51000000-0000-4000-8000-000000000001', '{"rows": []}', 'published'),
  ('draft-x', 'Draft', 'director', 'org', null, '{"rows": []}', 'draft');

select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.dashboards) = 0, 'leader two sees no dashboards');
reset role;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.dashboards) = 1, 'leader one sees their chapter dashboard');
do $$ begin
  insert into public.dashboards (slug, title, spec) values ('nope', 'Nope', '{}');
  raise exception 'leader created a dashboard directly';
exception when insufficient_privilege then null;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.dashboards) = 1, 'sevadaar sees published only');
select pg_temp.ok((select count(*) from public.metric_snapshots where metric_key = 'chapter_health'
                    and dims ->> 'ssa_id' in ('51000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000001')) = 2,
  'staff see every chapter');
reset role;

-- Anonymous: nothing from either table.
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ok((select count(*) from public.dashboards) = 0, 'anon sees no dashboards');
select pg_temp.ok((select count(*) from public.metric_verifications) = 0, 'anon sees no verifications');
reset role;
