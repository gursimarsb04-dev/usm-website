-- Prepended to every *_test.sql by scripts/db-test.sh (inside the test's
-- transaction, so it is rolled back). One person per role that matters, plus two
-- chapters with a leader each.
--
-- Switch caller with:
--   select set_config('request.jwt.claim.sub', '<uuid>', true); set local role authenticated;
-- and back to the superuser with: reset role;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'director@test.invalid'),
  ('50000000-0000-4000-8000-000000000001', 'sevadaar@test.invalid'),
  ('a0000000-0000-4000-8000-000000000001', 'viewer@test.invalid'),
  ('e0000000-0000-4000-8000-000000000001', 'reviewer@test.invalid'),
  ('c1000000-0000-4000-8000-000000000001', 'leader1@test.invalid'),
  ('c2000000-0000-4000-8000-000000000001', 'leader2@test.invalid');

-- Two chapters, one leader each.
insert into public.ssas (id, slug, name, school) values
  ('51000000-0000-4000-8000-000000000001', 'test-one', 'Test One SSA', 'Test University One'),
  ('52000000-0000-4000-8000-000000000001', 'test-two', 'Test Two SSA', 'Test University Two');

insert into public.profiles (id, full_name, role) values
  ('d0000000-0000-4000-8000-000000000001', 'Test Director', 'director'),
  ('50000000-0000-4000-8000-000000000001', 'Test Sevadaar', 'sevadaar'),
  ('a0000000-0000-4000-8000-000000000001', 'Test Viewer', 'viewer'),
  ('e0000000-0000-4000-8000-000000000001', 'Test Reviewer', 'sevadaar'),
  ('c1000000-0000-4000-8000-000000000001', 'Test Leader One', 'ssa_leader'),
  ('c2000000-0000-4000-8000-000000000001', 'Test Leader Two', 'ssa_leader')
on conflict (id) do update set role = excluded.role;
update public.profiles set ssa_id = '51000000-0000-4000-8000-000000000001' where id = 'c1000000-0000-4000-8000-000000000001';
update public.profiles set ssa_id = '52000000-0000-4000-8000-000000000001' where id = 'c2000000-0000-4000-8000-000000000001';

insert into public.approval_reviewers (profile_id, role)
values ('e0000000-0000-4000-8000-000000000001', 'sikhi');

-- Assertion helper: select pg_temp.ok(<condition>, '<what should be true>');
create function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'assertion failed: %', what; end if;
end $$;
grant execute on function pg_temp.ok(boolean, text) to anon, authenticated;
