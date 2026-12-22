-- 023: playbooks, start_playbook, handover, chapter and staff access to work.
-- Publish the event playbook for chapters; give the sevadaar a grant_lead role.
update public.playbooks set status = 'published' where slug = 'plan-an-event';
insert into public.role_assignments (role_key, profile_id) values ('grant_lead', '50000000-0000-4000-8000-000000000001');

-- Leader one starts the event playbook for their chapter.
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true);
set local role authenticated;
create temp table started on commit drop as
  select public.start_playbook((select id from public.playbooks where slug = 'plan-an-event'), date '2027-03-20',
                               '51000000-0000-4000-8000-000000000001') as pid;
select pg_temp.ok((select count(*) from public.tasks where project_id = (select pid from started)) = 8, 'eight event tasks');
select pg_temp.ok((select due_date from public.tasks where project_id = (select pid from started) and sort = 1) = date '2027-03-20' - 42,
  'first task is due 42 days before the event');
select pg_temp.ok((select due_date from public.projects where id = (select pid from started)) = date '2027-03-27', 'project due on the last step');
select pg_temp.ok((select bool_and(owner_id = auth.uid()) from public.tasks where project_id = (select pid from started)), 'starter owns the tasks');
select pg_temp.ok((select count(*) from public.activity where subject_id = (select pid from started)) = 1, 'start logged and visible to the chapter');

-- Not for another chapter, not a staff playbook, not a draft.
do $$ begin
  perform public.start_playbook((select id from public.playbooks where slug = 'plan-an-event'), current_date, '52000000-0000-4000-8000-000000000001');
  raise exception 'started for another chapter';
exception when raise_exception then if sqlerrm = 'started for another chapter' then raise; end if; end $$;
select pg_temp.ok((select count(*) from public.playbooks where slug = 'apply-for-a-grant') = 0, 'leaders cannot see staff or draft playbooks');
reset role;

-- Leader two cannot see leader one's work.
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.tasks) = 0, 'leader two sees no tasks of chapter one');
select pg_temp.ok((select count(*) from public.projects) = 0, 'leader two sees no projects of chapter one');
update public.tasks set status = 'done';
reset role;
select pg_temp.ok((select count(*) from public.tasks where status = 'done') = 0, 'leader two changed nothing');

-- Staff read all work; a sevadaar cannot start a draft playbook; the director can.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.tasks) >= 8, 'sevadaar sees chapter work');
do $$ begin
  perform public.start_playbook((select id from public.playbooks where slug = 'apply-for-a-grant'), current_date);
  raise exception 'sevadaar started a draft';
exception when raise_exception then if sqlerrm = 'sevadaar started a draft' then raise; end if; end $$;
reset role;

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
create temp table grant_proj on commit drop as
  select public.start_playbook((select id from public.playbooks where slug = 'apply-for-a-grant'), date '2027-05-01', null, 'Test Foundation grant') as pid;
select pg_temp.ok((select title from public.projects where id = (select pid from grant_proj)) = 'Test Foundation grant', 'custom title');
select pg_temp.ok((select count(*) from public.tasks where project_id = (select pid from grant_proj)
                    and owner_id = '50000000-0000-4000-8000-000000000001') = 6, 'grant_lead steps go to the role holder');
select pg_temp.ok((select owner_id from public.tasks where project_id = (select pid from grant_proj) and owner_role = 'director')
                  = 'd0000000-0000-4000-8000-000000000001', 'unassigned role falls back to the starter');

-- Handover: the sevadaar's open grant work and role move to the reviewer.
update public.tasks set status = 'done' where project_id = (select pid from grant_proj) and sort = 1;
select pg_temp.ok((public.handover('50000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001') ->> 'tasks')::int = 5,
  'five open tasks moved (the done one stays)');
select pg_temp.ok((select owner_id from public.tasks where project_id = (select pid from grant_proj) and sort = 1)
                  = '50000000-0000-4000-8000-000000000001', 'done task keeps its owner');
select pg_temp.ok(public.role_holder('grant_lead', null) = 'e0000000-0000-4000-8000-000000000001', 'role moved');
select pg_temp.ok((select count(*) from public.role_assignments where role_key = 'grant_lead') = 2, 'old assignment kept with an end date');
select pg_temp.ok(exists (select 1 from public.activity where verb = 'handover'), 'handover logged');
reset role;

-- A sevadaar cannot hand over someone else.
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin
  perform public.handover('d0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001');
  raise exception 'sevadaar handed over the director';
exception when raise_exception then if sqlerrm = 'sevadaar handed over the director' then raise; end if; end $$;
reset role;

-- Anonymous sees no playbooks, roles or activity.
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.ok((select count(*) from public.playbooks) = 0, 'anon: no playbooks');
select pg_temp.ok((select count(*) from public.activity) = 0, 'anon: no activity');
reset role;
