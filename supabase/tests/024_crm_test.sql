-- 024: CRM privacy, backfill, duplicates, merge via approval and revert.
-- Fixture data: a grant funder, an individual donor with contact details, a foundation donor.
insert into public.donors (id, display_name, donor_type, email, phone) values
  ('d2000000-0000-4000-8000-000000000001', 'Pat Example', 'individual', 'pat@test.invalid', '555-0100'),
  ('d3000000-0000-4000-8000-000000000001', 'The Test Foundation, Inc.', 'foundation', null, null);
insert into public.grants (id, title, funder) values
  ('a1000000-0000-4000-8000-000000000001', 'Test grant', 'Test Foundation');
-- Re-run the backfill (idempotent) so it sees the fixtures, twice to prove it.
select public.crm_backfill();
select public.crm_backfill();

select pg_temp.ok((select count(*) from public.organizations where public.norm_name(name) = 'test foundation') = 1,
  'grant funder and foundation donor become one organization');
select pg_temp.ok((select donor_id from public.organizations where public.norm_name(name) = 'test foundation') = 'd3000000-0000-4000-8000-000000000001',
  'organization linked to the donor');
select pg_temp.ok((select sensitivity from public.organizations where public.norm_name(name) = 'test foundation') = 'staff',
  'funder already visible through grants stays staff-visible');
select pg_temp.ok((select organization_id from public.grants where id = 'a1000000-0000-4000-8000-000000000001') is not null, 'grant linked');
select pg_temp.ok(exists (select 1 from public.relationships where kind = 'funder_of' and to_id = 'a1000000-0000-4000-8000-000000000001'), 'funder_of link');
select pg_temp.ok((select sensitivity from public.people where donor_id = 'd2000000-0000-4000-8000-000000000001') = 'director', 'donor person is director-only');
select pg_temp.ok((select email from public.person_private pp join public.people p on p.id = pp.person_id
                    where p.donor_id = 'd2000000-0000-4000-8000-000000000001') = 'pat@test.invalid', 'contact copied to person_private');
select pg_temp.ok(public.norm_name('The Sikh Coalition, Inc.') = 'sikh coalition', 'norm_name');

-- The sevadaar creates two records for the same mentor and owns one.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into public.people (id, display_name, kind, tags, owner_id) values
  ('b1000000-0000-4000-8000-000000000001', 'Sam Mentor', 'mentor', '{law}', auth.uid()),
  ('b2000000-0000-4000-8000-000000000001', 'sam  mentor', 'mentor', '{lsat}', null);
insert into public.person_private (person_id, email) values ('b1000000-0000-4000-8000-000000000001', 'sam@test.invalid');
select pg_temp.ok((select count(*) from public.people where kind = 'donor') = 0, 'sevadaar cannot see donor people');
select pg_temp.ok((select count(*) from public.person_private) = 1, 'sevadaar sees only the private row of a record they own');
do $$ begin
  insert into public.person_private (person_id, email) values ('b2000000-0000-4000-8000-000000000001', 'x@test.invalid');
  raise exception 'wrote private fields on a record they do not own';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.people (display_name, sensitivity) values ('Secret', 'director');
  raise exception 'sevadaar created a director-only record';
exception when insufficient_privilege then null; end $$;
select pg_temp.ok((select count(*) from public.find_duplicates('person')) = 1, 'one duplicate pair by name');
create temp table req on commit drop as
  select public.request_record_merge('person', 'b1000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'same mentor') as id;
do $$ begin
  perform public.request_record_merge('person', 'b1000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001');
  raise exception 'second merge request accepted';
exception when unique_violation then null; end $$;
do $$ begin
  perform public.decide_approval((select id from req), 'approve');
  raise exception 'sevadaar approved a merge';
exception when insufficient_privilege then null; end $$;
insert into public.relationships (from_type, from_id, kind, to_type, to_id) values
  ('person', 'b2000000-0000-4000-8000-000000000001', 'mentor_of', 'ssa', '51000000-0000-4000-8000-000000000001');
insert into public.activity (subject_type, subject_id, verb, summary) values
  ('person', 'b2000000-0000-4000-8000-000000000001', 'note', 'Met at the conference');
reset role;

-- Another sevadaar (the reviewer) cannot read Sam's private row.
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.person_private) = 0, 'non-owner sevadaar reads no private fields');
select pg_temp.ok((select count(*) from public.people where display_name ilike 'sam%') = 2, 'but sees the staff records');
reset role;

-- Director approves: one record, links and notes moved, tags unioned.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((public.decide_approval((select id from req), 'approve')).status = 'applied', 'merge applied');
select pg_temp.ok(not exists (select 1 from public.people where id = 'b2000000-0000-4000-8000-000000000001'), 'dropped record gone');
select pg_temp.ok((select tags from public.people where id = 'b1000000-0000-4000-8000-000000000001') @> '{law,lsat}', 'tags unioned');
select pg_temp.ok((select from_id from public.relationships where kind = 'mentor_of') = 'b1000000-0000-4000-8000-000000000001', 'link moved');
select pg_temp.ok((select count(*) from public.activity where subject_id = 'b1000000-0000-4000-8000-000000000001') = 2, 'note moved and merge logged');

-- Revert: both records back, link and note back on the dropped record.
select pg_temp.ok((public.revert_approval((select id from req))).status = 'reverted', 'merge reverted');
select pg_temp.ok((select tags from public.people where id = 'b2000000-0000-4000-8000-000000000001') = '{lsat}', 'dropped record restored');
select pg_temp.ok((select tags from public.people where id = 'b1000000-0000-4000-8000-000000000001') = '{law}', 'kept record restored');
select pg_temp.ok((select from_id from public.relationships where kind = 'mentor_of') = 'b2000000-0000-4000-8000-000000000001', 'link restored');
select pg_temp.ok((select count(*) from public.activity where subject_id = 'b2000000-0000-4000-8000-000000000001' and verb = 'note') = 1, 'note restored');
select pg_temp.ok((select email from public.person_private where person_id = 'b1000000-0000-4000-8000-000000000001') = 'sam@test.invalid', 'private row untouched');
select pg_temp.ok((select count(*) from public.find_duplicates('person') where reason = 'same email') = 0, 'director email matching runs');
reset role;

-- Organization merge keeps grant links and reverts them.
insert into public.organizations (id, name, kind) values ('0a000000-0000-4000-8000-000000000001', 'Test Foundation Inc', 'funder');
update public.grants set organization_id = '0a000000-0000-4000-8000-000000000001' where id = 'a1000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
create temp table oreq on commit drop as
  select public.request_record_merge('organization',
    (select id from public.organizations where donor_id = 'd3000000-0000-4000-8000-000000000001'),
    '0a000000-0000-4000-8000-000000000001') as id;
select public.decide_approval((select id from oreq), 'approve');
select pg_temp.ok((select organization_id from public.grants where id = 'a1000000-0000-4000-8000-000000000001')
                  = (select id from public.organizations where donor_id = 'd3000000-0000-4000-8000-000000000001'), 'grant moved to kept org');
select public.revert_approval((select id from oreq));
select pg_temp.ok((select organization_id from public.grants where id = 'a1000000-0000-4000-8000-000000000001') = '0a000000-0000-4000-8000-000000000001', 'grant restored');
reset role;

-- Chapter leaders and anonymous users see no CRM records.
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.people) + (select count(*) from public.organizations) + (select count(*) from public.relationships) = 0,
  'chapter leader sees no CRM rows');
select pg_temp.ok((select count(*) from public.source_registry where audience = 'staff') = 0, 'leader sees only chapter sources');
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ok((select count(*) from public.people) + (select count(*) from public.person_private) + (select count(*) from public.organizations) = 0, 'anon sees nothing');
reset role;
