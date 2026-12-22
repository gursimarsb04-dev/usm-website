-- 027: task_create and skill_change approvals, new agent tools, record summaries.
insert into public.projects (id, title) values ('e7000000-0000-4000-8000-000000000001', 'Spring retreat');
insert into public.people (id, display_name, kind, sensitivity, owner_id) values
  ('b7000000-0000-4000-8000-000000000001', 'Visible Partner', 'partner_contact', 'staff', null),
  ('b7000000-0000-4000-8000-000000000002', 'Private Donor', 'donor', 'director', 'd0000000-0000-4000-8000-000000000001');
insert into public.agent_runs (id, runtime, profile_id, question)
values ('f7000000-0000-4000-8000-000000000001', 'managed', '50000000-0000-4000-8000-000000000001', 'notes');

-- Summaries: new records get a stale row; timeline changes mark it stale again.
select pg_temp.ok((select stale from public.record_summaries where subject_type = 'person' and subject_id = 'b7000000-0000-4000-8000-000000000001'), 'new person has a stale summary row');
update public.record_summaries set stale = false, summary = 'Partner contact.' where subject_id = 'b7000000-0000-4000-8000-000000000001';
insert into public.activity (subject_type, subject_id, verb, summary) values ('person', 'b7000000-0000-4000-8000-000000000001', 'called', 'Called about the retreat');
select pg_temp.ok((select stale from public.record_summaries where subject_id = 'b7000000-0000-4000-8000-000000000001'), 'activity marks the summary stale');
select pg_temp.ok((public.summary_input('person', 'b7000000-0000-4000-8000-000000000001') -> 'timeline' -> 0 ->> 'verb') = 'called', 'summary input has the timeline');
select pg_temp.ok(public.summary_input('person', 'b7000000-0000-4000-8000-000000000001')::text not like '%email%', 'summary input has no private fields');
update public.record_summaries set summary = 'Director-only donor.' where subject_id = 'b7000000-0000-4000-8000-000000000002';

-- Summaries follow record visibility.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok(exists (select 1 from public.record_summaries where subject_id = 'b7000000-0000-4000-8000-000000000001'), 'sevadaar reads a staff summary');
select pg_temp.ok(not exists (select 1 from public.record_summaries where subject_id = 'b7000000-0000-4000-8000-000000000002'), 'sevadaar cannot read a director-only summary');
do $$ begin
  update public.record_summaries set summary = 'edited' where subject_id = 'b7000000-0000-4000-8000-000000000001';
  if found then raise exception 'client edited a summary'; end if;
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.agent_skills (name, body) values ('usm-voice', 'Write however you like, nobody checks.');
  raise exception 'client wrote a skill directly';
exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

-- Agent tools: summaries read as the asker; proposals become approvals and change nothing yet.
select pg_temp.ok((public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'get_record_summary',
  '{"type":"person","id":"b7000000-0000-4000-8000-000000000001"}') ->> 'summary') = 'Partner contact.', 'agent reads a visible summary');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'get_record_summary',
  '{"type":"person","id":"b7000000-0000-4000-8000-000000000002"}') ? 'error', 'agent cannot read a hidden summary');

create temp table tc on commit drop as
  select (public.agent_tool('50000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'propose_tasks',
    '{"summary":"From the retreat call","source":"meeting notes","tasks":[
       {"title":"Book the venue","due_date":"2027-01-15","project_id":"e7000000-0000-4000-8000-000000000001","owner_id":"50000000-0000-4000-8000-000000000001"},
       {"title":"Draft the schedule"}]}') ->> 'approval_id')::uuid as id;
select pg_temp.ok((select id from tc) is not null, 'tasks proposed');
select pg_temp.ok(not exists (select 1 from public.tasks where title = 'Book the venue'), 'no task before approval');
select pg_temp.ok((select approval_ids @> array[(select id from tc)] from public.agent_runs where id = 'f7000000-0000-4000-8000-000000000001'), 'run records the proposal');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_tasks', '{"tasks":[{"title":""}]}') ? 'error', 'empty title refused');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_tasks',
  '{"tasks":[{"title":"x","owner_id":"a0000000-0000-4000-8000-000000000001"}]}') ? 'error', 'a non-staff owner is refused');
select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_tasks',
  '{"tasks":[{"title":"x","due_date":"next week"}]}') ? 'error', 'a made-up date is refused');
select pg_temp.ok(public.agent_tool('c1000000-0000-4000-8000-000000000001', null, 'propose_tasks', '{"tasks":[{"title":"x"}]}') ? 'error', 'chapter leader cannot propose tasks');

select pg_temp.ok(public.agent_tool('50000000-0000-4000-8000-000000000001', null, 'propose_skill_change',
  '{"skill":"usm-voice","body":"A new voice guide that is long enough."}') ? 'error', 'sevadaar cannot propose skill changes');
create temp table sk on commit drop as
  select (public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'propose_skill_change',
    '{"skill":"usm-voice","body":"Plain, warm and specific. Cite every number."}') ->> 'approval_id')::uuid as id;
create temp table sg on commit drop as
  select (public.agent_tool('d0000000-0000-4000-8000-000000000001', null, 'propose_skill_change',
    '{"skill":"sikhi-gate","body":"Any Gurbani quote needs a Sikhi reviewer first."}') ->> 'approval_id')::uuid as id;
select pg_temp.ok((select reviewer_role from public.approvals where id = (select id from sk)) = 'director', 'ordinary skill change goes to a director');
select pg_temp.ok((select reviewer_role from public.approvals where id = (select id from sg)) = 'sikhi', 'sikhi-gate skill goes to a Sikhi reviewer');
select pg_temp.ok((select diff ->> 'before' from public.approvals where id = (select id from sk)) like '%agent/skills/usm-voice/SKILL.md%', 'diff names the current version');

grant select on tc, sk, sg to authenticated;

-- Director approves and reverts.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from tc), 'approve');
select pg_temp.ok((select count(*) from public.tasks where title in ('Book the venue', 'Draft the schedule')) = 2, 'approved tasks created');
select pg_temp.ok((select due_date = '2027-01-15' and project_id = 'e7000000-0000-4000-8000-000000000001' from public.tasks where title = 'Book the venue'), 'task fields kept');
select public.revert_approval((select id from tc));
select pg_temp.ok(not exists (select 1 from public.tasks where title in ('Book the venue', 'Draft the schedule')), 'revert removes the tasks');

select public.decide_approval((select id from sk), 'approve');
select pg_temp.ok((select body from public.agent_skills where name = 'usm-voice') like 'Plain, warm%', 'skill stored on approval');
create temp table sk2 on commit drop as
  select public.request_approval('skill_change', '{"skill":"usm-voice","body":"Second version of the voice guide."}') as id;
select public.decide_approval((select id from sk2), 'approve');
select pg_temp.ok((select version from public.agent_skills where name = 'usm-voice') = 2, 'second change bumps the version');
select public.revert_approval((select id from sk2));
select pg_temp.ok((select body from public.agent_skills where name = 'usm-voice') like 'Plain, warm%', 'revert restores the previous text');
select public.revert_approval((select id from sk));
select pg_temp.ok(not exists (select 1 from public.agent_skills where name = 'usm-voice'), 'reverting the first change removes the row');
do $$ begin
  perform public.decide_approval((select id from sg), 'approve');
  raise exception 'sikhi-gate skill approved without sign-off';
exception when insufficient_privilege then null; end $$;
reset role;
