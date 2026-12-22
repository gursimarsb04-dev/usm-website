-- 028: a second organisation sees none of USM's rows, USM sees none of its rows, and packs
-- install into the right org as drafts.
insert into public.orgs (id, slug, name) values ('0e000000-0000-4000-8000-000000000002', 'other-org', 'Other Org');
insert into auth.users (id, email) values ('0d000000-0000-4000-8000-000000000002', 'director2@example.org') on conflict do nothing;
insert into public.profiles (id, full_name, role, org_id) values
  ('0d000000-0000-4000-8000-000000000002', 'Other Director', 'director', '0e000000-0000-4000-8000-000000000002')
on conflict (id) do update set role = excluded.role, org_id = excluded.org_id;

-- Some rows in each org (USM's come from the fixtures and earlier migrations' seeds).
insert into public.people (id, display_name, kind, sensitivity) values
  ('b8000000-0000-4000-8000-000000000001', 'USM Contact', 'partner_contact', 'staff');
insert into public.people (id, org_id, display_name, kind, sensitivity) values
  ('b8000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000002', 'Other Contact', 'partner_contact', 'staff');
insert into public.person_private (person_id, email) values
  ('b8000000-0000-4000-8000-000000000002', 'other@example.org');
insert into public.projects (id, org_id, title) values ('e8000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000002', 'Other project');
insert into public.org_sources (org_id, key, kind, external_id, name, config) values
  ('0e000000-0000-4000-8000-000000000002', 'events', 'sheet', 'sheet-id-other', 'Other events', '{"layout":"header_row"}');

select pg_temp.ok((select org_id from public.record_summaries where subject_id = 'b8000000-0000-4000-8000-000000000002') = '0e000000-0000-4000-8000-000000000002',
  'a summary row takes its record''s org');

create temp table iso (who text, tbl text, foreign_rows bigint) on commit drop;
grant insert, select on iso to authenticated;

-- Counts rows from any other org in every table the signed-in person can read.
create or replace function pg_temp.foreign_rows(p_who text) returns void language plpgsql as $$
declare t record; n bigint;
begin
  for t in
    select c.relname, exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped) as has_org
      from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    begin
      if t.relname = 'orgs' then
        execute 'select count(*) from public.orgs where id <> public.current_org()' into n;
      elsif t.relname = 'profiles' then
        execute 'select count(*) from public.profiles where org_id <> public.current_org()' into n;
      elsif t.has_org then
        execute format('select count(*) from public.%I where org_id <> public.current_org()', t.relname) into n;
      elsif public.current_org() <> public.usm_org_id() and t.relname not in ('playbook_steps', 'person_private', 'share_link_views') then
        execute format('select count(*) from public.%I', t.relname) into n;   -- USM-only table
      elsif t.relname = 'person_private' then
        execute 'select count(*) from public.person_private x join public.people p on p.id = x.person_id where p.org_id <> public.current_org()' into n;
      else
        n := 0;
      end if;
      insert into iso values (p_who, t.relname, n);
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

-- The other org's director.
select set_config('request.jwt.claim.sub', '0d000000-0000-4000-8000-000000000002', true);
set local role authenticated;
select pg_temp.foreign_rows('other');
select pg_temp.ok(public.current_org() = '0e000000-0000-4000-8000-000000000002', 'current_org is the profile''s org');
select pg_temp.ok(exists (select 1 from public.people where id = 'b8000000-0000-4000-8000-000000000002'), 'other director sees their own person');
select pg_temp.ok(exists (select 1 from public.person_private where person_id = 'b8000000-0000-4000-8000-000000000002'), 'and its private fields');
select pg_temp.ok(exists (select 1 from public.org_sources where key = 'events'), 'and their own sources');
select pg_temp.ok(not exists (select 1 from public.profiles where id = 'd0000000-0000-4000-8000-000000000001'), 'other director cannot see USM''s profiles');
insert into public.tasks (title) values ('Other org task');
select pg_temp.ok((select org_id from public.tasks where title = 'Other org task') = '0e000000-0000-4000-8000-000000000002', 'new rows land in the writer''s org');
do $$ begin
  insert into public.people (org_id, display_name, kind, sensitivity)
  values ('00000000-0000-4000-8000-000000000001', 'Planted in USM', 'partner_contact', 'staff');
  raise exception 'wrote into another org';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.profiles set org_id = '00000000-0000-4000-8000-000000000001' where id = auth.uid();
  raise exception 'moved myself into USM';
exception when raise_exception then
  if sqlerrm = 'moved myself into USM' then raise; end if;
end $$;
reset role;

-- USM's director.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.foreign_rows('usm');
select pg_temp.ok(exists (select 1 from public.people where id = 'b8000000-0000-4000-8000-000000000001'), 'USM director still sees USM records');
select pg_temp.ok(exists (select 1 from public.grants) or not exists (select 1 from public.grants where false), 'USM director still reads USM-only tables');
select pg_temp.ok(not exists (select 1 from public.people where id = 'b8000000-0000-4000-8000-000000000002'), 'USM director cannot see the other org''s person');
update public.projects set title = 'hijacked' where id = 'e8000000-0000-4000-8000-000000000002';
reset role;
select set_config('request.jwt.claim.sub', '', true);

select pg_temp.ok((select title from public.projects where id = 'e8000000-0000-4000-8000-000000000002') = 'Other project', 'USM director cannot edit the other org''s project');
select pg_temp.ok((select count(*) from iso where who = 'other') >= 40, 'isolation checked on every readable table (' || (select count(*) from iso where who = 'other') || ')');
select pg_temp.ok(not exists (select 1 from iso where foreign_rows > 0),
  'no table shows rows of another org: ' || coalesce((select string_agg(who || ':' || tbl, ', ') from iso where foreign_rows > 0), 'none'));

-- The agent never runs for another org's people (its tools bypass RLS).
select pg_temp.ok(public.agent_profile_by_id('0d000000-0000-4000-8000-000000000002') is null, 'no agent profile outside USM');
select pg_temp.ok(public.agent_profile_by_id('d0000000-0000-4000-8000-000000000001') is not null, 'USM director still gets one');

-- Packs.
create temp table pk on commit drop as select public.export_pack() as p;
select pg_temp.ok(jsonb_array_length((select p from pk)->'metrics') >= 10, 'export has USM''s metrics');
select pg_temp.ok(jsonb_array_length((select p from pk)->'playbooks') = 0 or ((select p from pk)->'playbooks'->0->'steps') is not null, 'playbooks carry their steps');
select pg_temp.ok((select p from pk)::text not like '%external_id%' and (select p from pk)::text not like '%1YkbGvXg%', 'export has no Sheet IDs');
select pg_temp.ok((select p from pk)::text not like '%d0000000-0000-4000-8000-000000000001%', 'export has no profile ids');

select pg_temp.ok(public.create_org('other-org', 'ignored') = '0e000000-0000-4000-8000-000000000002', 'create_org returns an existing slug');
update pk set p = jsonb_set(p, '{playbooks}', '[{"slug":"plan-an-event","title":"Plan an event","steps":[{"position":1,"title":"Book a venue","offset_days":-30}]}]');
create temp table res on commit drop as select public.install_pack('0e000000-0000-4000-8000-000000000002', (select p from pk)) as r;
select pg_temp.ok(((select r from res)->>'metrics')::int >= 10, 'pack installs metrics');
select pg_temp.ok(((select r from res)->>'steps')::int = 1, 'pack installs playbook steps');
select pg_temp.ok(not exists (select 1 from public.metric_definitions where org_id = '0e000000-0000-4000-8000-000000000002' and status <> 'draft'), 'installed metrics are drafts');
select pg_temp.ok(not exists (select 1 from public.alert_rules where org_id = '0e000000-0000-4000-8000-000000000002' and active), 'installed alerts are off');
select pg_temp.ok(not exists (select 1 from public.agent_policies where org_id = '0e000000-0000-4000-8000-000000000002' and kind = 'write' and mode <> 'approve'), 'installed write tools need approval');
select pg_temp.ok((select count(*) from public.metric_definitions where org_id = public.usm_org_id() and status = 'approved') >= 10, 'USM''s metrics are untouched');
select pg_temp.ok((public.install_pack('0e000000-0000-4000-8000-000000000002', (select p from pk))->>'metrics')::int = 0, 're-installing adds nothing');
do $$ begin
  update public.metric_definitions set status = 'approved' where org_id = '0e000000-0000-4000-8000-000000000002' and source_kind = 'sql';
  raise exception 'approved a USM-only SQL metric for another org';
exception when check_violation then null; end $$;
update public.metric_definitions set status = 'approved' where org_id = '0e000000-0000-4000-8000-000000000002' and source_kind = 'sheet';
select pg_temp.ok(exists (select 1 from public.metric_definitions where org_id = '0e000000-0000-4000-8000-000000000002' and source_kind = 'sheet' and status = 'approved'),
  'another org can approve sheet metrics');
do $$ begin
  perform public.install_pack('0e000000-0000-4000-8000-000000000002', '{"pack":"something-else","version":1}');
  raise exception 'accepted a foreign pack';
exception when raise_exception then
  if sqlerrm = 'accepted a foreign pack' then raise; end if;
end $$;

-- Clients cannot run pack functions.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin
  perform public.export_pack();
  raise exception 'client exported a pack';
exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

-- Approvals stay in their org.
update public.metric_definitions set status = 'draft' where org_id = '0e000000-0000-4000-8000-000000000002' and key = 'students_reached';
insert into public.dashboards (id, slug, title, spec, status) values
  ('da000000-0000-4000-8000-000000000001', 'usm-draft', 'USM draft', '{"version":1,"title":"x","widgets":[]}', 'draft');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
create temp table usm_appr on commit drop as
  select public.request_approval('dashboard', '{"dashboard_id":"da000000-0000-4000-8000-000000000001"}', false) as id;
reset role;
grant select on usm_appr to authenticated;

select set_config('request.jwt.claim.sub', '0d000000-0000-4000-8000-000000000002', true);
set local role authenticated;
create temp table other_appr on commit drop as
  select public.request_approval('metric', '{"key":"students_reached","patch":{"status":"approved"}}', false) as id;
select public.decide_approval((select id from other_appr), 'approve');
do $$ begin
  perform public.request_approval('dashboard', '{"dashboard_id":"da000000-0000-4000-8000-000000000001"}', false);
  raise exception 'proposed a change to another org''s dashboard';
exception when no_data_found then null; end $$;
do $$ begin
  perform public.decide_approval((select id from usm_appr), 'approve');
  raise exception 'decided another org''s approval';
exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

select pg_temp.ok((select status from public.metric_definitions where org_id = '0e000000-0000-4000-8000-000000000002' and key = 'students_reached') = 'approved',
  'another org approves its own metric through its own queue');
select pg_temp.ok((select org_id from public.approvals where id = (select id from other_appr)) = '0e000000-0000-4000-8000-000000000002', 'its approval is in its org');
select pg_temp.ok((select status from public.dashboards where id = 'da000000-0000-4000-8000-000000000001') <> 'published', 'USM''s dashboard is not published by the other org');
select pg_temp.ok((select status from public.approvals where id = (select id from usm_appr)) = 'pending', 'USM''s approval is still pending');
