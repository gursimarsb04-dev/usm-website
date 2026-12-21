-- 021: who can read and write the new tables.

-- A public snapshot under 5 and one over 5, plus a private one.
insert into public.metric_snapshots (metric_key, period, value) values
  ('students_reached', 'spring-2026', 472),
  ('events_this_term', 'fall-2026', 3),
  ('grants_by_stage', 'test', 12);
insert into public.sync_runs (source_key, status) values ('usm_events', 'ok');

-- ── anon ──
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select pg_temp.ok((select count(*) from public.site_sections where page_slug = 'about') = 3, 'anon reads the about sections');
select pg_temp.ok((select count(*) from public.site_sections where page_slug = 'home') = 3, 'anon reads the home sections');
select pg_temp.ok((select count(*) from public.metric_snapshots) = 0, 'anon sees no raw snapshots');
select pg_temp.ok((select count(*) from public.metric_definitions) = 0, 'anon sees no metric definitions');
select pg_temp.ok((select count(*) from public.approvals) = 0, 'anon sees no approvals');
select pg_temp.ok((select count(*) from public.sync_runs) = 0, 'anon sees no sync runs');
select pg_temp.ok((select count(*) from public.org_sources) = 0, 'anon sees no sources');
select pg_temp.ok((select count(*) from public.orgs) = 0, 'anon sees no orgs');

-- public_metrics: public-safe only, under-5 suppressed.
select pg_temp.ok((select value from public.public_metrics where metric_key = 'students_reached' and period = 'spring-2026') = 472,
  'public_metrics shows 472');
select pg_temp.ok((select value is null and suppressed from public.public_metrics where metric_key = 'events_this_term' and period = 'fall-2026'),
  'public_metrics suppresses counts under 5');
select pg_temp.ok(not exists (select 1 from public.public_metrics where metric_key = 'grants_by_stage'),
  'public_metrics hides director-only metrics');

do $$ begin
  perform 1 from public.metric_grants_by_stage;
  raise exception 'anon could read a raw metric view';
exception when insufficient_privilege then null;
end $$;

do $$ begin
  insert into public.site_sections (page_slug, section_key, content) values ('about', 'hack', '{}');
  raise exception 'anon could write site_sections';
exception when insufficient_privilege then null;
end $$;

do $$ begin
  perform public.decide_approval(gen_random_uuid(), 'approve');
  raise exception 'anon could call decide_approval';
exception when insufficient_privilege then null;
end $$;

reset role;

-- ── viewer (signed in, not staff) ──
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.metric_snapshots) = 0, 'viewer sees no raw snapshots');
select pg_temp.ok((select count(*) from public.approvals) = 0, 'viewer sees no approvals');
do $$ begin
  perform public.request_site_edit('about', 'timeline', '[]'::jsonb, false);
  raise exception 'viewer could propose a site edit';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── sevadaar (staff) ──
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.metric_snapshots) >= 3, 'staff read snapshots');
select pg_temp.ok((select count(*) from public.sync_runs) = 0, 'sync runs are director-only');
do $$ begin
  perform public.decide_approval(gen_random_uuid(), 'approve');
  raise exception 'a sevadaar could decide approvals';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  update public.site_sections set content = '[]' where page_slug = 'about';
  if found then raise exception 'a sevadaar could edit site_sections directly'; end if;
end $$;
do $$ begin
  perform public.refresh_sql_metric_snapshots();
  raise exception 'a sevadaar could run the metric refresh';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── director ──
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.sync_runs) = 1, 'director reads sync runs');
select pg_temp.ok((select count(*) from public.org_sources where kind = 'sheet') = 2, 'director reads the two sheet sources');
do $$ begin
  insert into public.approvals (kind) values ('site_edit');
  raise exception 'approvals accepted a direct insert';
exception when insufficient_privilege then null;
end $$;
reset role;
