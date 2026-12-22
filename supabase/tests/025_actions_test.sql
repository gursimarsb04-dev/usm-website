-- 025: approvals for record_change, grant_stage, metric, dashboard, email_draft; gap metrics;
-- alert rules; dashboards drafts; share links.
insert into public.grants (id, title, funder, stage) values
  ('a5000000-0000-4000-8000-000000000001', 'Unowned grant', 'Somebody', 'research');
insert into public.events (id, ssa_id, title, starts_at) values
  ('e5000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', 'Past meetup', now() - interval '10 days');
select public.refresh_sql_metric_snapshots();

select pg_temp.ok(exists (select 1 from public.metric_snapshots where metric_key = 'gap_grants_no_owner'
  and dims ->> 'grant_id' = 'a5000000-0000-4000-8000-000000000001'), 'unowned grant listed as a gap');
select pg_temp.ok(exists (select 1 from public.metric_snapshots where metric_key = 'gap_events_no_attendance'
  and dims ->> 'event_id' = 'e5000000-0000-4000-8000-000000000001'), 'event without attendance listed');
select pg_temp.ok(not exists (select 1 from public.metric_snapshots where metric_key = 'gap_chapters_no_contact'
  and dims ->> 'ssa_id' = '51000000-0000-4000-8000-000000000001'), 'chapter with a recent event is not a gap');
select pg_temp.ok(not exists (select 1 from public.metric_snapshots where metric_key like 'gap_%' and source_ref ? 'error'), 'gap views compute');
select pg_temp.ok((select count(*) from public.alert_rules where active) = 0 and (select count(*) from public.alert_rules) >= 4, 'alert rules seeded inactive');

-- Sevadaar proposes a grant stage move and a record change.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into public.people (id, display_name, kind) values ('b5000000-0000-4000-8000-000000000001', 'Pat Partner', 'partner_contact');
create temp table gs on commit drop as
  select public.request_approval('grant_stage', '{"grant_id":"a5000000-0000-4000-8000-000000000001","stage":"selected"}') as id;
create temp table rc on commit drop as
  select public.request_approval('record_change', '{"type":"person","id":"b5000000-0000-4000-8000-000000000001","patch":{"next_step":"Send deck","tags":["sponsor"]},"summary":"Update Pat"}') as id;
do $$ begin
  perform public.request_approval('grant_stage', '{"grant_id":"a5000000-0000-4000-8000-000000000001","stage":"won"}');
  raise exception 'bad stage accepted';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.request_approval('record_change', '{"type":"person","id":"b5000000-0000-4000-8000-000000000001","patch":{"sensitivity":"staff"}}');
  raise exception 'unlisted field accepted';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.request_approval('grant_stage', '{"grant_id":"a5000000-0000-4000-8000-000000000001","stage":"submitted"}');
  raise exception 'second pending proposal accepted';
exception when unique_violation then null; end $$;
select pg_temp.ok((select diff -> 'before' ->> 'stage' from public.approvals where id = (select id from gs)) = 'research', 'diff shows the current value');

-- Staff draft dashboard; submitting moves it to pending.
insert into public.dashboards (id, slug, title, audience, spec, owner_id)
values ('da500000-0000-4000-8000-000000000001', 'my-board', 'My board', 'public',
        '{"version":1,"title":"My board","widgets":[{"type":"stat","metric":"active_chapters"}]}', auth.uid());
do $$ begin
  insert into public.dashboards (slug, title, spec, owner_id, status)
  values ('sneaky', 'Sneaky', '{"version":1,"title":"x","widgets":[]}', auth.uid(), 'published');
  raise exception 'staff published directly';
exception when insufficient_privilege then null; end $$;
create temp table db on commit drop as
  select public.request_approval('dashboard', '{"dashboard_id":"da500000-0000-4000-8000-000000000001"}', true) as id;
select pg_temp.ok((select status from public.dashboards where id = 'da500000-0000-4000-8000-000000000001') = 'pending', 'dashboard pending');
create temp table em on commit drop as
  select public.request_approval('email_draft', '{"subject":"Hello","body":"Draft body","summary":"Monthly note"}') as id;
reset role;

-- Director decides.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from gs), 'approve');
select pg_temp.ok((select stage from public.grants where id = 'a5000000-0000-4000-8000-000000000001') = 'selected', 'grant stage applied');
select pg_temp.ok(exists (select 1 from public.grant_stage_history where grant_id = 'a5000000-0000-4000-8000-000000000001' and to_stage = 'selected'), 'stage history written');
select public.revert_approval((select id from gs));
select pg_temp.ok((select stage from public.grants where id = 'a5000000-0000-4000-8000-000000000001') = 'research', 'grant stage reverted');

select public.decide_approval((select id from rc), 'approve');
select pg_temp.ok((select next_step from public.people where id = 'b5000000-0000-4000-8000-000000000001') = 'Send deck'
                  and (select tags from public.people where id = 'b5000000-0000-4000-8000-000000000001') = '{sponsor}', 'record change applied');
select public.revert_approval((select id from rc));
select pg_temp.ok((select next_step from public.people where id = 'b5000000-0000-4000-8000-000000000001') is null
                  and (select tags from public.people where id = 'b5000000-0000-4000-8000-000000000001') = '{}', 'record change reverted');
select pg_temp.ok((select count(*) from public.activity where subject_id = 'b5000000-0000-4000-8000-000000000001') = 2, 'record change logged');

do $$ begin
  perform public.decide_approval((select id from db), 'approve');
  raise exception 'Sikhi-flagged dashboard approved without sign-off';
exception when insufficient_privilege then null; end $$;
select public.decide_approval((select id from db), 'reject');
select pg_temp.ok((select status from public.dashboards where id = 'da500000-0000-4000-8000-000000000001') = 'draft', 'rejected dashboard back to draft');

create temp table m on commit drop as
  select public.request_approval('metric', '{"key":"gap_grants_no_owner","patch":{"freshness_hours":6}}') as id;
select public.decide_approval((select id from m), 'approve');
select pg_temp.ok((select freshness_hours from public.metric_definitions where key = 'gap_grants_no_owner') = 6, 'metric change applied');
select public.revert_approval((select id from m));
select pg_temp.ok((select freshness_hours from public.metric_definitions where key = 'gap_grants_no_owner') = 2, 'metric change reverted');

select pg_temp.ok((public.decide_approval((select id from em), 'approve')).applied_ref ->> 'ready_to_send' = 'true', 'email draft cleared to send');

-- Director publishes a dashboard through approval and shares it.
update public.dashboards set status = 'draft' where id = 'da500000-0000-4000-8000-000000000001';
create temp table db2 on commit drop as
  select public.request_approval('dashboard', '{"dashboard_id":"da500000-0000-4000-8000-000000000001"}') as id;
select public.decide_approval((select id from db2), 'approve');
select pg_temp.ok((select status || version from public.dashboards where id = 'da500000-0000-4000-8000-000000000001') = 'published2', 'dashboard published, version bumped');
insert into public.share_links (dashboard_id, label, token_hash, expires_at)
values ('da500000-0000-4000-8000-000000000001', 'Test funder', repeat('a', 64), now() + interval '30 days');
do $$ begin
  insert into public.share_links (dashboard_id, label, token_hash, expires_at)
  values ('da500000-0000-4000-8000-000000000001', 'Forever', repeat('b', 64), now() + interval '2 years');
  raise exception 'over-long share link accepted';
exception when check_violation then null; end $$;
reset role;

-- Sevadaars cannot see share links; open_share_link (service role) counts views.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.share_links) = 0, 'staff cannot read share links');
do $$ begin
  perform public.open_share_link(repeat('a', 64));
  raise exception 'authenticated user opened a share link via RPC';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.ok((select count(*) from public.open_share_link(repeat('a', 64))) = 1, 'valid link opens');
select pg_temp.ok((select view_count from public.share_links where token_hash = repeat('a', 64)) = 1, 'view counted');
update public.share_links set revoked_at = now() where token_hash = repeat('a', 64);
select pg_temp.ok((select count(*) from public.open_share_link(repeat('a', 64))) = 0, 'revoked link does not open');
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ok((select count(*) from public.share_links) + (select count(*) from public.alert_rules) = 0, 'anon sees nothing');
reset role;
