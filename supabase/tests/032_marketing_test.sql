-- 032: marketing metrics, the Ad Grants table and the content_post approval kind.
delete from public.newsletter_subscribers;
delete from public.registrations;

insert into public.newsletter_subscribers (email, source, created_at) values
  ('a@test.invalid', 'blog:sikh-scholarships', now()),
  ('b@test.invalid', 'blog', now()),
  ('c@test.invalid', 'footer', now() - interval '70 days'),
  ('d@test.invalid', null, now());
insert into public.registrations (event_slug, full_name, email, payment_status) values
  ('13hacks-2027', 'A', 'a@test.invalid', 'paid'),
  ('13hacks-2027', 'B', 'b@test.invalid', 'free'),
  ('13hacks-2027', 'C', 'c@test.invalid', 'pending'),
  ('retreat', 'D', 'd@test.invalid', 'pending');
select public.refresh_sql_metric_snapshots();

create function pg_temp.v(k text, p text, d jsonb default '{}') returns numeric language sql as $$
  select value from public.metric_snapshots where metric_key = k and period = p and dims = d
$$;
select pg_temp.ok(pg_temp.v('email_signups', 'all') = 4, 'all signups');
select pg_temp.ok(pg_temp.v('email_signups', 'last-30d') = 3, 'last 30 days');
select pg_temp.ok(pg_temp.v('email_signups', 'last-30d', '{"source": "blog"}') = 2, 'source is the part before the colon');
select pg_temp.ok(pg_temp.v('email_signups', 'last-30d', '{"source": "unknown"}') = 1, 'missing source is named');
select pg_temp.ok((select count(*) from public.metric_snapshots where metric_key = 'email_signups' and dims = '{}' and period ~ '^\d{4}-\d{2}$') between 3 and 4,
  'every month since the first signup has a row');
select pg_temp.ok(pg_temp.v('event_registrations', 'all') = 2, 'only paid and free count as confirmed');
select pg_temp.ok(pg_temp.v('event_registrations', 'all', '{"event_slug": "retreat"}') = 0, 'an event with only pending rows shows 0');
select pg_temp.ok(pg_temp.v('event_registrations', 'all', '{"payment_status": "pending"}') = 2, 'pending is counted separately');

select pg_temp.ok(pg_temp.v('ad_grants_ctr', '2026-11') = 3.46, 'November CTR');
select pg_temp.ok(pg_temp.v('ad_grants_ctr', '2026-12') = 3.54, 'December CTR');
select pg_temp.ok(pg_temp.v('ad_grants_spend_30d', 'last-30d') = 19.61, 'spend');
select pg_temp.ok(pg_temp.v('ad_grants_conversions_30d', 'last-30d') = 0, 'conversions');
select pg_temp.ok((select source_ref ->> 'as_of' = '2026-12-19' and source_ref ->> 'source' like 'Grok Bot audit%'
                     from public.metric_snapshots where metric_key = 'ad_grants_ctr' and period = '2026-12'), 'source and as-of date travel with the number');
select pg_temp.ok(not exists (select 1 from public.metric_snapshots where source_ref ? 'error'), 'every metric refreshed cleanly');

insert into public.approvals (kind, target_ref, payload, status, decided_by, decided_at)
values ('content_post', '{"table": "notion_content_calendar", "id": "441ba3cd-3947-8192-a953-f4709474965e"}', '{"title": "Post"}', 'applied', 'x', now());

select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.ad_grants_metrics) = 0, 'sevadaars do not read the ads table');
reset role;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.ad_grants_metrics) = 3, 'directors do');
select pg_temp.ok((select count(*) from public.approvals where kind = 'content_post') = 1, 'directors see post decisions');
reset role;

-- "Mark as live" in /portal/review: a director closes an approved Slack website update.
insert into public.staged_website_updates (id, page, section, summary, proposed_copy, status, approved_by) values
  ('99000000-0000-4000-8000-000000000001', 'About', 'Intro', 'Plain', 'We partner with campuses.', 'approved_queued', 'U1'),
  ('99000000-0000-4000-8000-000000000002', 'About', 'Kirtan', 'Gated', 'Join us for kirtan.', 'approved_queued', 'U1');
set local role authenticated;
update public.staged_website_updates set status = 'published', published_at = now() where id = '99000000-0000-4000-8000-000000000001';
select pg_temp.ok((select status from public.approvals where kind = 'staged_update' and target_ref ->> 'id' = '99000000-0000-4000-8000-000000000001') = 'applied',
  'marking it live moves the approval to applied');
do $$ begin
  update public.staged_website_updates set status = 'published' where id = '99000000-0000-4000-8000-000000000002';
  raise exception 'a gated update went live without sign-off';
exception when insufficient_privilege then null;
end $$;
reset role;
