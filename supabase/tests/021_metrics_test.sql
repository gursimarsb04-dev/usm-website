-- 021: SQL metric views and refresh_sql_metric_snapshots().
-- Start from empty source tables (all of this rolls back).
delete from public.grants;
delete from public.support_requests;
delete from public.email_list_segments;
delete from public.approvals;

insert into public.grants (title, funder, amount, deadline, stage) values
  ('A', 'F1', 10000, current_date + 10, 'research'),
  ('B', 'F2', 5000,  current_date + 40, 'draft_zero'),
  ('C', 'F3', 2500,  current_date + 5,  'submitted'),
  ('D', 'F4', 7000,  null,              'awarded'),
  ('E', 'F5', 1500,  null,              'reporting_due'),
  ('F', 'F6', 999,   current_date + 3,  'declined');
insert into public.grants (title, funder, amount, stage, is_example) values ('Example', 'X', 1e6, 'awarded', true);

insert into public.support_requests (request_type, details, status) values
  ('speaker', 'x', 'new'), ('funding', 'y', 'new'), ('other', 'z', 'done');

insert into public.email_list_segments (slug, name, mailchimp_list_id, mailchimp_tag, subscriber_count) values
  ('all', 'All', 'L1', null, 812),
  ('students', 'Students', 'L1', 'student', 300);   -- a tag: not the list total

select public.refresh_sql_metric_snapshots();

create temp view snap as
  select metric_key, period, dims, value, source_ref from public.metric_snapshots;

select pg_temp.ok((select value from snap where metric_key = 'grants_by_stage' and dims = '{}') = 6,
  'grants_by_stage total ignores examples');
select pg_temp.ok((select value from snap where metric_key = 'grants_by_stage' and dims = '{"stage": "awarded"}') = 1,
  'grants_by_stage per stage');
select pg_temp.ok((select value from snap where metric_key = 'grant_dollars_awarded' and dims = '{}') = 8500,
  'awarded + reporting_due dollars, no examples');
select pg_temp.ok((select value from snap where metric_key = 'grant_deadlines_30d' and dims = '{}') = 1,
  'only open grants due in 30 days');
select pg_temp.ok((select value from snap where metric_key = 'open_form_submissions' and dims = '{}') >= 2,
  'open form submissions counts new support requests');
select pg_temp.ok((select value from snap where metric_key = 'open_form_submissions'
                    and dims = '{"form": "support_requests"}') = 2, 'per-form row');
select pg_temp.ok((select value from snap where metric_key = 'mailchimp_list_size' and dims = '{}') = 812,
  'Mailchimp list size uses the untagged list segment');
select pg_temp.ok((select value from snap where metric_key = 'approvals_waiting' and dims = '{}') = 0,
  'no approvals waiting');

-- A stage that disappears loses its dims row on the next refresh.
update public.grants set stage = 'research' where stage = 'awarded';
select public.refresh_sql_metric_snapshots();
select pg_temp.ok(not exists (select 1 from snap where metric_key = 'grants_by_stage' and dims = '{"stage": "awarded"}'),
  'stale dims row removed');
select pg_temp.ok((select value from snap where metric_key = 'grants_by_stage' and dims = '{"stage": "research"}') = 2,
  'refresh updates values in place');
select pg_temp.ok((select count(*) from public.metric_snapshots where metric_key = 'grants_by_stage' and dims = '{}') = 1,
  'one row per metric/period/dims');

-- No Mailchimp data means unavailable (null), not zero.
delete from public.email_list_segments;
select public.refresh_sql_metric_snapshots();
select pg_temp.ok((select value is null from snap where metric_key = 'mailchimp_list_size' and dims = '{}'),
  'missing Mailchimp data is null');

-- Every approved SQL definition produced a snapshot without error.
select pg_temp.ok(not exists (
  select 1 from public.metric_definitions d
   where d.status = 'approved' and d.source_kind = 'sql'
     and not exists (select 1 from public.metric_snapshots s
                      where s.metric_key = d.key and not (s.source_ref ? 'error'))),
  'every SQL metric refreshed cleanly');

-- Sheet metrics are public-safe and shown through public_metrics; SQL ones are not.
select pg_temp.ok((select count(*) from public.metric_definitions where public_safe) = 3, 'three public-safe metrics');
select pg_temp.ok(not exists (select 1 from public.public_metrics where metric_key = 'grants_by_stage'), 'grants stay private');
