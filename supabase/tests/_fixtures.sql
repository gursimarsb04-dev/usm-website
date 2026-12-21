-- Prepended to every *_test.sql by scripts/db-test.sh (inside the test's
-- transaction, so it is rolled back). Four people, one per role that matters.
--
-- Switch caller with:
--   select set_config('request.jwt.claim.sub', '<uuid>', true); set local role authenticated;
-- and back to the superuser with: reset role;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'director@test.invalid'),
  ('50000000-0000-4000-8000-000000000001', 'sevadaar@test.invalid'),
  ('a0000000-0000-4000-8000-000000000001', 'viewer@test.invalid'),
  ('e0000000-0000-4000-8000-000000000001', 'reviewer@test.invalid');

insert into public.profiles (id, full_name, role) values
  ('d0000000-0000-4000-8000-000000000001', 'Test Director', 'director'),
  ('50000000-0000-4000-8000-000000000001', 'Test Sevadaar', 'sevadaar'),
  ('a0000000-0000-4000-8000-000000000001', 'Test Viewer', 'viewer'),
  ('e0000000-0000-4000-8000-000000000001', 'Test Reviewer', 'sevadaar')
on conflict (id) do update set role = excluded.role;

insert into public.approval_reviewers (profile_id, role)
values ('e0000000-0000-4000-8000-000000000001', 'sikhi');

-- Assertion helper: select pg_temp.ok(<condition>, '<what should be true>');
create function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'assertion failed: %', what; end if;
end $$;
grant execute on function pg_temp.ok(boolean, text) to anon, authenticated;
