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

-- Post changes: one open change per post, then one line in the shared logs, without the copy.
insert into public.content_post_changes (id, post_id, actor_id, action, summary, title, gated, sikhi_ok, copy_before, copy_after) values
  ('77000000-0000-4000-8000-000000000001', '441ba3cd-3947-8192-a953-f4709474965e', 'd0000000-0000-4000-8000-000000000001', 'approve', 'approved "Post"', 'Post', false, false, 'SECRET COPY', 'SECRET COPY'),
  ('77000000-0000-4000-8000-000000000002', '441ba3cd-3947-8192-a953-f4709474965f', 'e0000000-0000-4000-8000-000000000001', 'approve', 'approved "Gated"', 'Gated', true, true, 'GATED COPY', 'GATED COPY');
do $$ begin
  insert into public.content_post_changes (post_id, actor_id, action) values ('441ba3cd-3947-8192-a953-f4709474965e', 'd0000000-0000-4000-8000-000000000001', 'edit_copy');
  raise exception 'two open changes on one post';
exception when unique_violation then null;
end $$;
select public.finish_content_post_change('77000000-0000-4000-8000-000000000001', 'done');
select public.finish_content_post_change('77000000-0000-4000-8000-000000000001', 'done');
select public.finish_content_post_change('77000000-0000-4000-8000-000000000002', 'done');
select pg_temp.ok((select array_agg(summary) from public.activity where subject_type = 'content_post' and summary like '%Post%') = array['Test Director approved "Post"'],
  'one activity line with the name, even when closed twice');
select pg_temp.ok(not exists (select 1 from public.activity a where to_jsonb(a)::text like '%COPY%'), 'activity never holds the copy');
select pg_temp.ok((select sikhi_signed_off_by from public.approvals where kind = 'content_post' and payload ->> 'title' = 'Gated') = 'e0000000-0000-4000-8000-000000000001',
  'the reviewer is recorded as the sign-off');

select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.ad_grants_metrics) = 0, 'sevadaars do not read the ads table');
select pg_temp.ok((select count(*) from public.metric_snapshots where metric_key in ('email_signups', 'event_registrations', 'ad_grants_ctr',
    'ad_grants_spend_30d', 'ad_grants_conversions_30d', 'donations_by_month', 'grants_by_stage')) = 0, 'a sevadaar cannot read director metrics');
select pg_temp.ok(not exists (select 1 from public.metric_definitions where audience = 'director'), 'or their definitions');
select pg_temp.ok((select count(*) from public.metric_snapshots where metric_key = 'chapter_health') > 0, 'chapter health is still for all staff');
select pg_temp.ok((select count(*) from public.content_post_changes) = 0, 'staff who do not review posts cannot read their copy');
do $$ begin
  perform public.mark_staged_update_live(gen_random_uuid());
  raise exception 'a sevadaar marked an update live';
exception when insufficient_privilege then null;
end $$;
reset role;
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'get_metric', '{"key":"ad_grants_ctr"}') ? 'error', 'nor through the agent');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'list_metrics', '{}')::text not like '%ad_grants%', 'which does not list them either');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'get_metric', '{"key":"chapter_health"}') ? 'snapshots', 'the agent still answers staff metrics');
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'get_metric', '{"key":"ad_grants_ctr"}') #>> '{snapshots,0,as_of}' like '2026-12-19%',
  'a director gets it, dated to the audit');
-- Another organization with the same metric key never mixes in.
insert into public.orgs (id, slug, name) values ('11111111-0000-4000-8000-000000000001', 'other-org', 'Other');
insert into public.metric_definitions (org_id, key, label, source_kind, sql_view, source_key, audience, status) values
  ('11111111-0000-4000-8000-000000000001', 'chapter_health', 'Other org health', 'sheet', null, 'x', 'ssa', 'approved'),
  ('11111111-0000-4000-8000-000000000001', 'only_other', 'Only other', 'sheet', null, 'x', 'ssa', 'approved');
insert into public.metric_snapshots (org_id, metric_key, period, value) values ('11111111-0000-4000-8000-000000000001', 'chapter_health', 'other', 999);
select pg_temp.ok(r ->> 'label' = 'Chapter health' and r::text not like '%999%', 'get_metric reads the caller''s org')
  from public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'get_metric', '{"key":"chapter_health"}') r;
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'get_metric', '{"key":"only_other"}') ? 'error', 'and nothing from another');
select pg_temp.ok(public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'list_metrics', '{}')::text not like '%ther org%', 'list_metrics too');
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select array_agg(title) from public.content_post_changes) = array['Gated'], 'a Sikhi reviewer reads gated posts only');
reset role;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.ad_grants_metrics) = 3, 'directors do');
select pg_temp.ok((select count(*) from public.approvals where kind = 'content_post') = 2, 'directors see post decisions');
reset role;

-- "Mark as live" in /portal/review: a director closes an approved Slack website update.
insert into public.staged_website_updates (id, page, section, summary, proposed_copy, status, approved_by) values
  ('99000000-0000-4000-8000-000000000001', 'About', 'Intro', 'Plain', 'We partner with campuses.', 'approved_queued', 'U1'),
  ('99000000-0000-4000-8000-000000000002', 'About', 'Kirtan', 'Gated', 'Join us for kirtan.', 'approved_queued', 'U1');
create temp table live on commit drop as select id, target_ref ->> 'id' as target from public.approvals where kind = 'staged_update';
grant select on live to authenticated;
set local role authenticated;
select public.mark_staged_update_live((select id from live where target = '99000000-0000-4000-8000-000000000001'));
select pg_temp.ok((select status = 'applied' and applied_ref ->> 'published_by' = 'd0000000-0000-4000-8000-000000000001' and decided_by = 'U1'
                     from public.approvals where target_ref ->> 'id' = '99000000-0000-4000-8000-000000000001'),
  'marking it live records who did it, next to who approved');
do $$ begin
  perform public.mark_staged_update_live((select id from live where target = '99000000-0000-4000-8000-000000000002'));
  raise exception 'a gated update went live without sign-off';
exception when insufficient_privilege then null;
end $$;
reset role;
