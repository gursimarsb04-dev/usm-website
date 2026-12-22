-- 023: work tracking. Projects and tasks grow into a small project tracker,
-- playbooks turn a repeatable process into dated tasks, role assignments say who
-- holds which job (so handover is one step), and activity keeps a timeline.
--
--   projects, tasks        + org_id, priority, sort; projects + ssa_id, playbook_id, anchor_date;
--                            tasks + playbook_step_id, owner_role
--   playbooks              a named process with an anchor ("Event date", "Grant deadline")
--   playbook_steps         title, offset in days from the anchor, owner role
--   role_assignments       who holds a role (org-wide or for one chapter), with dates
--   activity               timeline rows for any record (used again by the CRM in 024)
--   start_playbook()       playbook + anchor date + chapter -> project with dated, assigned tasks
--   handover()             move open work and roles from one person to another, logged
--
-- Access: staff (directors, sevadaars) read all work; sevadaars change what they own;
-- chapter leaders read and change their own chapter's projects and tasks.
--
-- Seeded playbooks are drafts with suggested offsets marked [Director to confirm];
-- nobody outside staff sees them until a director publishes them.
--
-- Safe to re-run.

-- ── 1. Projects and tasks ──────────────────────────────────────────────────
alter table public.projects
  add column if not exists org_id      uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  add column if not exists priority    text not null default 'normal',
  add column if not exists sort        int not null default 0,
  add column if not exists ssa_id      uuid references public.ssas(id) on delete set null,
  add column if not exists anchor_date date;

alter table public.tasks
  add column if not exists org_id     uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  add column if not exists priority   text not null default 'normal',
  add column if not exists sort       int not null default 0,
  add column if not exists owner_role text;

do $$ begin
  alter table public.projects add constraint projects_priority_check check (priority in ('low', 'normal', 'high', 'urgent'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.tasks add constraint tasks_priority_check check (priority in ('low', 'normal', 'high', 'urgent'));
exception when duplicate_object then null; end $$;

create index if not exists projects_ssa_id_idx on public.projects (ssa_id);

-- ── 2. Playbooks ───────────────────────────────────────────────────────────
create table if not exists public.playbooks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  slug         text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  title        text not null,
  description  text,
  anchor_label text not null default 'Start date',
  audience     text not null default 'staff' check (audience in ('staff', 'chapter')),
  status       text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (org_id, slug)
);

create table if not exists public.playbook_steps (
  id          uuid primary key default gen_random_uuid(),
  playbook_id uuid not null references public.playbooks(id) on delete cascade,
  position    int not null,
  title       text not null,
  description text,
  offset_days int not null default 0 check (offset_days between -365 and 365),
  owner_role  text,
  unique (playbook_id, position)
);

alter table public.projects add column if not exists playbook_id uuid references public.playbooks(id) on delete set null;
alter table public.tasks add column if not exists playbook_step_id uuid references public.playbook_steps(id) on delete set null;

drop trigger if exists playbooks_updated_at on public.playbooks;
create trigger playbooks_updated_at before update on public.playbooks for each row execute function public.set_updated_at();

-- ── 3. Role assignments ────────────────────────────────────────────────────
-- role_key is free text on purpose ("grant_lead", "events_lead", "chapter_president").
-- ssa_id null = an org-wide role.
create table if not exists public.role_assignments (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  role_key   text not null check (role_key ~ '^[a-z0-9_]{2,40}$'),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  ssa_id     uuid references public.ssas(id) on delete cascade,
  starts_on  date not null default current_date,
  ends_on    date,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create unique index if not exists role_assignments_one_active
  on public.role_assignments (org_id, role_key, coalesce(ssa_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where ends_on is null;

-- ── 4. Activity ────────────────────────────────────────────────────────────
create table if not exists public.activity (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default '00000000-0000-4000-8000-000000000001' references public.orgs(id) on delete cascade,
  subject_type text not null check (subject_type ~ '^[a-z_]{2,40}$'),
  subject_id   uuid,
  ssa_id       uuid references public.ssas(id) on delete set null,
  verb         text not null check (verb ~ '^[a-z_]{2,40}$'),
  summary      text not null check (char_length(summary) <= 2000),
  payload      jsonb not null default '{}'::jsonb,
  actor_id     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists activity_subject_idx on public.activity (subject_type, subject_id, created_at desc);

-- ── 5. RPCs ────────────────────────────────────────────────────────────────
-- Who holds a role for a chapter (chapter-specific first, then org-wide).
create or replace function public.role_holder(p_role text, p_ssa uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select profile_id from public.role_assignments
   where role_key = p_role and ends_on is null and (ssa_id = p_ssa or ssa_id is null)
   order by (ssa_id is null), starts_on desc
   limit 1;
$$;

create or replace function public.start_playbook(
  p_playbook uuid, p_anchor date, p_ssa uuid default null, p_title text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pb   public.playbooks;
  s    public.playbook_steps;
  pid  uuid;
  who  uuid;
  me   uuid := auth.uid();
begin
  select * into pb from public.playbooks where id = p_playbook;
  if not found then raise exception 'playbook not found'; end if;
  if p_anchor is null then raise exception 'anchor date is required'; end if;

  if public.is_staff() then
    if pb.status = 'archived' then raise exception 'playbook is archived'; end if;
    if pb.status = 'draft' and not public.is_director() then raise exception 'playbook is a draft'; end if;
  elsif public.my_role() = 'ssa_leader' then
    if pb.status <> 'published' or pb.audience <> 'chapter' then raise exception 'playbook not available'; end if;
    if p_ssa is distinct from public.my_ssa() then raise exception 'chapter leaders start playbooks for their own chapter'; end if;
  else
    raise exception 'not allowed';
  end if;

  insert into public.projects (org_id, title, description, status, owner_id, due_date, ssa_id, playbook_id, anchor_date)
  values (pb.org_id, coalesce(nullif(trim(p_title), ''), pb.title), pb.description, 'active', me,
          p_anchor + coalesce((select max(offset_days) from public.playbook_steps where playbook_id = pb.id), 0),
          p_ssa, pb.id, p_anchor)
  returning id into pid;

  for s in select * from public.playbook_steps where playbook_id = pb.id order by position loop
    who := case
      when s.owner_role is null or s.owner_role = 'starter' then me
      else coalesce(public.role_holder(s.owner_role, p_ssa), me)
    end;
    insert into public.tasks (org_id, project_id, title, description, status, owner_id, due_date, ssa_id,
                              playbook_step_id, owner_role, sort)
    values (pb.org_id, pid, s.title, s.description, 'todo', who, p_anchor + s.offset_days, p_ssa,
            s.id, s.owner_role, s.position);
  end loop;

  insert into public.activity (org_id, subject_type, subject_id, ssa_id, verb, summary, payload)
  values (pb.org_id, 'project', pid, p_ssa, 'started_playbook',
          format('Started "%s" anchored on %s', pb.title, p_anchor),
          jsonb_build_object('playbook_id', pb.id, 'anchor_date', p_anchor));
  return pid;
end;
$$;

-- Move open work and roles from one person to another in one step.
-- Directors can hand over anyone; staff can hand over their own work.
create or replace function public.handover(
  p_from uuid, p_to uuid, p_ssa uuid default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_tasks int; n_projects int; n_grants int := 0; n_help int := 0; n_roles int;
  r record;
  summary text;
begin
  if p_from is null or p_to is null or p_from = p_to then raise exception 'pick two different people'; end if;
  if not (public.is_director() or (public.is_staff() and p_from = auth.uid())) then
    raise exception 'only directors can hand over someone else''s work';
  end if;
  if not exists (select 1 from public.profiles where id = p_to and role in ('director', 'usm_admin', 'sevadaar', 'ssa_leader')) then
    raise exception 'the new owner needs a portal account';
  end if;

  update public.tasks set owner_id = p_to
   where owner_id = p_from and status not in ('done', 'cancelled') and (p_ssa is null or ssa_id = p_ssa);
  get diagnostics n_tasks = row_count;

  update public.projects set owner_id = p_to
   where owner_id = p_from and status not in ('done', 'cancelled') and (p_ssa is null or ssa_id = p_ssa);
  get diagnostics n_projects = row_count;

  if p_ssa is null then
    update public.grants set owner_id = p_to
     where owner_id = p_from and stage not in ('awarded', 'declined');
    get diagnostics n_grants = row_count;
    update public.help_requests set assigned_to = p_to
     where assigned_to = p_from and status <> 'resolved';
    get diagnostics n_help = row_count;
  end if;

  n_roles := 0;
  for r in select * from public.role_assignments
            where profile_id = p_from and ends_on is null and (p_ssa is null or ssa_id = p_ssa) loop
    update public.role_assignments set ends_on = current_date where id = r.id;
    insert into public.role_assignments (org_id, role_key, profile_id, ssa_id) values (r.org_id, r.role_key, p_to, r.ssa_id);
    n_roles := n_roles + 1;
  end loop;

  summary := format('Handover: %s open task(s), %s project(s), %s grant(s), %s help request(s), %s role(s) moved',
                    n_tasks, n_projects, n_grants, n_help, n_roles);
  insert into public.activity (subject_type, subject_id, ssa_id, verb, summary, payload)
  values ('profile', p_to, p_ssa, 'handover', summary,
          jsonb_build_object('from', p_from, 'to', p_to, 'note', p_note));
  return jsonb_build_object('tasks', n_tasks, 'projects', n_projects, 'grants', n_grants,
                            'help_requests', n_help, 'roles', n_roles);
end;
$$;

revoke execute on function public.start_playbook(uuid, date, uuid, text) from public, anon;
grant execute on function public.start_playbook(uuid, date, uuid, text) to authenticated;
revoke execute on function public.handover(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.handover(uuid, uuid, uuid, text) to authenticated;
revoke execute on function public.role_holder(text, uuid) from public, anon;

-- ── 6. RLS ─────────────────────────────────────────────────────────────────
alter table public.playbooks        enable row level security;
alter table public.playbook_steps   enable row level security;
alter table public.role_assignments enable row level security;
alter table public.activity         enable row level security;

-- Staff see all work (sevadaars still only change what they own, per 011).
drop policy if exists tasks_staff_read on public.tasks;
create policy tasks_staff_read on public.tasks for select using (public.is_staff());
drop policy if exists projects_staff_read on public.projects;
create policy projects_staff_read on public.projects for select using (public.is_staff());

-- Chapter leaders: their own chapter's work.
drop policy if exists tasks_chapter_rw on public.tasks;
create policy tasks_chapter_rw on public.tasks for all
  using (public.my_role() = 'ssa_leader' and ssa_id is not null and ssa_id = public.my_ssa())
  with check (public.my_role() = 'ssa_leader' and ssa_id is not null and ssa_id = public.my_ssa());
drop policy if exists projects_chapter_rw on public.projects;
create policy projects_chapter_rw on public.projects for all
  using (public.my_role() = 'ssa_leader' and ssa_id is not null and ssa_id = public.my_ssa())
  with check (public.my_role() = 'ssa_leader' and ssa_id is not null and ssa_id = public.my_ssa());

drop policy if exists playbooks_director_all on public.playbooks;
create policy playbooks_director_all on public.playbooks for all using (public.is_director()) with check (public.is_director());
drop policy if exists playbooks_read on public.playbooks;
create policy playbooks_read on public.playbooks for select using (
  (public.is_staff() and status <> 'archived')
  or (public.my_role() = 'ssa_leader' and status = 'published' and audience = 'chapter')
);

drop policy if exists playbook_steps_director_all on public.playbook_steps;
create policy playbook_steps_director_all on public.playbook_steps for all using (public.is_director()) with check (public.is_director());
drop policy if exists playbook_steps_read on public.playbook_steps;
create policy playbook_steps_read on public.playbook_steps for select using (
  exists (select 1 from public.playbooks p where p.id = playbook_id)  -- inherits playbooks_read
);

drop policy if exists role_assignments_director_all on public.role_assignments;
create policy role_assignments_director_all on public.role_assignments for all using (public.is_director()) with check (public.is_director());
drop policy if exists role_assignments_read on public.role_assignments;
create policy role_assignments_read on public.role_assignments for select using (
  public.is_staff() or (ssa_id is not null and ssa_id = public.my_ssa())
);

drop policy if exists activity_staff_read on public.activity;
create policy activity_staff_read on public.activity for select using (public.is_staff());
drop policy if exists activity_chapter_read on public.activity;
create policy activity_chapter_read on public.activity for select using (ssa_id is not null and ssa_id = public.my_ssa());
drop policy if exists activity_staff_insert on public.activity;
create policy activity_staff_insert on public.activity for insert
  with check ((public.is_staff() or (ssa_id is not null and ssa_id = public.my_ssa())) and actor_id = auth.uid());

-- ── 7. Seed playbooks (drafts) ─────────────────────────────────────────────
-- Steps follow the site's own flows (event submission and approval, registrations,
-- archive summary, Wrapped; grant stages and the Draft Zero checklist; the chapter
-- portal's handover prompts). Offsets are suggestions for a director to confirm.
insert into public.playbooks (slug, title, description, anchor_label, audience, status) values
  ('plan-an-event', 'Plan an event', 'From idea to archive for a chapter or USM event. [Director to confirm] the suggested offsets before publishing.', 'Event date', 'chapter', 'draft'),
  ('apply-for-a-grant', 'Apply for a grant', 'Research to submission, following the grant stages and the Draft Zero checklist. [Director to confirm] the suggested offsets before publishing.', 'Grant deadline', 'staff', 'draft'),
  ('onboard-a-chapter-leader', 'Onboard a chapter leader', 'Get a new chapter leader signed in and their public page current. [Director to confirm] the suggested offsets before publishing.', 'Start date', 'staff', 'draft')
on conflict (org_id, slug) do nothing;

insert into public.playbook_steps (playbook_id, position, title, description, offset_days, owner_role)
select p.id, v.position, v.title, v.description, v.offset_days, v.owner_role
  from public.playbooks p
  join (values
    ('plan-an-event', 1, 'Pick the date, place and format', 'Check the campus calendar and room rules.', -42, 'starter'),
    ('plan-an-event', 2, 'Submit the event in the portal', 'Portal > Chapter > Events. It goes live on your page and the national calendar once approved.', -35, 'starter'),
    ('plan-an-event', 3, 'Ask USM for support if needed', 'Speakers, funding or resources: Portal > Chapter > Help.', -35, 'starter'),
    ('plan-an-event', 4, 'Share the registration link', 'Post it on your socials and email your community from the portal.', -21, 'starter'),
    ('plan-an-event', 5, 'Confirm roles for the day', null, -7, 'starter'),
    ('plan-an-event', 6, 'Run the event and count attendance', null, 0, 'starter'),
    ('plan-an-event', 7, 'Write the archive summary and add photos', 'A few lines on what happened and the attendance count.', 3, 'starter'),
    ('plan-an-event', 8, 'Add it to your Wrapped numbers', 'Portal > Chapter > Wrapped.', 7, 'starter'),

    ('apply-for-a-grant', 1, 'Confirm fit and eligibility', 'Read the funder page; note the real deadline and prompts.', -42, 'grant_lead'),
    ('apply-for-a-grant', 2, 'Create the platform account and read the open application', 'Draft Zero checklist, steps 1 and 2.', -35, 'grant_lead'),
    ('apply-for-a-grant', 3, 'Collect every question into the Google Doc', 'Draft Zero checklist, step 3.', -30, 'grant_lead'),
    ('apply-for-a-grant', 4, 'Write Draft Zero', 'Answer in the Google Doc and flag anything unsure. Draft Zero checklist, steps 4 and 5.', -21, 'grant_lead'),
    ('apply-for-a-grant', 5, 'Consulting review', 'Move the grant to Consulting review and get feedback.', -14, 'grant_lead'),
    ('apply-for-a-grant', 6, 'Director approval of the final', null, -7, 'director'),
    ('apply-for-a-grant', 7, 'Submit and record it', 'Move the grant to Submitted.', -2, 'grant_lead'),

    ('onboard-a-chapter-leader', 1, 'Link the leader''s account to the chapter', 'They sign in at /login; set their role to chapter leader and link the chapter (or approve their affiliation request).', 0, 'starter'),
    ('onboard-a-chapter-leader', 2, 'Leader confirms board, join link and socials', 'Portal > Chapter > My page.', 7, 'starter'),
    ('onboard-a-chapter-leader', 3, 'Walk through the chapter portal', 'Events, Help, Email, Wrapped and Resources.', 7, 'starter'),
    ('onboard-a-chapter-leader', 4, 'First event submitted', null, 30, 'starter'),
    ('onboard-a-chapter-leader', 5, 'Check in', 'Look at the chapter health score together.', 45, 'starter')
  ) as v(slug, position, title, description, offset_days, owner_role) on v.slug = p.slug
on conflict (playbook_id, position) do nothing;
