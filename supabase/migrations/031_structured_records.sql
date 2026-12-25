-- USM's private Notion mirror. Only the sync service writes these tables.
-- Props are flattened, redacted property values, never raw Notion user objects.
do $$
declare
  dataset text;
  relation_name text;
  fields jsonb := '{
    "events": "event_date date, end_date date, attendance integer, term text, location text",
    "chapters": "school text, region text, last_contact date, members integer",
    "grants": "deadline date, amount numeric, stage text, program text",
    "funders": "kind text, stage text, last_contact date",
    "meetings": "meeting_date date, decision text",
    "tasks": "due_date date, priority text, completed boolean",
    "assets": "kind text, asset_date date, participants integer"
  }';
begin
  for dataset in select jsonb_object_keys(fields) loop
    relation_name := 'brain_' || dataset;
    execute format('create table if not exists public.%I (
      notion_page_id uuid primary key,
      notion_url text not null,
      last_edited timestamptz not null,
      synced_at timestamptz not null default now(),
      title text not null,
      status text,
      currency text,
      year integer,
      props jsonb not null default ''{}''::jsonb,
      search_text text not null,
      %s
    )', relation_name, fields ->> dataset);
    execute format('create index if not exists %I on public.%I (year, status)', relation_name || '_year_status', relation_name);
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on public.%I from public, anon, authenticated', relation_name);
    execute format('grant select on public.%I to authenticated', relation_name);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation_name);
    execute format('drop policy if exists usm_directors_read on public.%I', relation_name);
    execute format('create policy usm_directors_read on public.%I for select to authenticated
      using (public.current_org() = public.usm_org_id() and public.is_director())', relation_name);
  end loop;
end $$;

create index if not exists brain_events_date on public.brain_events (event_date);
create index if not exists brain_grants_deadline on public.brain_grants (deadline);
create index if not exists brain_tasks_due on public.brain_tasks (due_date);
create index if not exists brain_meetings_date on public.brain_meetings (meeting_date);

-- The portal checks this policy through agent_tool before reading with the service client.
insert into public.agent_policies (tool, kind, mode, roles, description)
values ('query_records', 'external', 'auto', array['director','usm_admin'], 'Query the private USM Notion mirror.')
on conflict (org_id, tool) do nothing;

-- Do not let a permanently invalid summary occupy the front of the hourly
-- queue. The existing mark_summary_stale trigger explicitly sets stale=true
-- on a source edit, even when the old summary was already stale.
alter table public.record_summaries
  add column if not exists attempt_count integer not null default 0,
  add column if not exists retry_after timestamptz not null default '-infinity';

create or replace function public.reset_summary_retries() returns trigger
language plpgsql set search_path = public as $$
begin
  new.attempt_count := 0;
  new.retry_after := '-infinity';
  return new;
end $$;
revoke execute on function public.reset_summary_retries() from public, anon, authenticated;
drop trigger if exists summary_reset_retries on public.record_summaries;
create trigger summary_reset_retries before update of stale on public.record_summaries
  for each row execute function public.reset_summary_retries();
