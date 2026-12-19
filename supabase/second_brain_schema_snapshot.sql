-- Second Brain / public schema snapshot for Supabase project gbbppehxwtbfmxvjlada
-- Generated 2026-12-19 from the live database (read-only query). Structure only: no row data.
-- Columns are listed as "name data_type"; this is a reference snapshot, not a runnable migration.
-- Tables: 46, functions: 15

-- ===================== TABLES =====================
-- TABLE admin_config: id integer, username text, password text
-- TABLE affiliation_requests: id uuid, ssa_id uuid, user_id uuid, user_name text, user_email text, message text, status text, created_at timestamp with time zone
-- TABLE ai_helpers: id uuid, slug text, name text, description text, status text, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE ai_messages: id uuid, ssa_id uuid, user_id uuid, helper_id uuid, message text, response text, status text, is_example boolean, created_at timestamp with time zone
-- TABLE announcements: id uuid, slug text, title text, body text, starts_at timestamp with time zone, ends_at timestamp with time zone, published boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean, audience text, ssa_id uuid
-- TABLE chapter_memberships: id uuid, user_id uuid, ssa_id uuid, role_in_chapter text, school_year text, active boolean, created_at timestamp with time zone
-- TABLE chapter_page_content: id uuid, ssa_id uuid, about text, join_url text, socials jsonb, leaders jsonb, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean
-- TABLE content_changes: id uuid, table_name text, row_id uuid, field_name text, before_json jsonb, after_json jsonb, changed_by uuid, source text, approved boolean, approved_by uuid, approved_at timestamp with time zone, notes text, is_example boolean, created_at timestamp with time zone, status text, applied_at timestamp with time zone, reverted_at timestamp with time zone, requested_by_role text, ssa_id uuid, actor_kind text
-- TABLE donors: id uuid, display_name text, donor_type text, email text, phone text, notes text, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE email_list_segments: id uuid, slug text, name text, description text, filter jsonb, mailchimp_list_id text, mailchimp_tag text, subscriber_count integer, last_synced_at timestamp with time zone, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE events: id uuid, ssa_id uuid, title text, description text, starts_at timestamp with time zone, ends_at timestamp with time zone, location text, registration_url text, cover_photo_url text, archive_summary text, created_by uuid, created_at timestamp with time zone, type text, status text, year text, is_current boolean, recap_url text, attendance_count integer, registration_source text
-- TABLE faqs: id uuid, slug text, question text, answer text, category text, sort_order integer, published boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean
-- TABLE form_responses: id uuid, form_id uuid, created_at timestamp with time zone, answers jsonb, name text, email text, registration_id uuid, question_labels jsonb, user_agent text, referrer text
-- TABLE forms: id uuid, slug text, title text, description text, status text, closes_at timestamp with time zone, event_slug text, questions jsonb, settings jsonb, created_by uuid, updated_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE gifts: id uuid, donor_id uuid, amount numeric, currency text, gift_date date, method text, campaign text, designation text, receipt_sent boolean, notes text, is_example boolean, created_at timestamp with time zone
-- TABLE google_ads_metrics: id uuid, campaign text, day date, spend numeric, impressions integer, clicks integer, ctr numeric, conversions numeric, is_example boolean, created_at timestamp with time zone
-- TABLE grant_stage_history: id uuid, grant_id uuid, from_stage text, to_stage text, changed_by uuid, changed_at timestamp with time zone
-- TABLE grants: id uuid, title text, funder text, amount numeric, deadline date, platform_url text, owner_id uuid, doc_link text, notes text, decision_date date, report_due date, stage text, draft_zero_checklist jsonb, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, notion_page_id text, year text, currency text, stage_changed_at timestamp with time zone, drive_folder_url text, funder_id text
-- TABLE help_request_messages: id uuid, request_id uuid, author_id uuid, body text, created_at timestamp with time zone
-- TABLE help_requests: id uuid, ssa_id uuid, submitted_by uuid, category text, description text, urgency text, status text, assigned_to uuid, director_response text, resolved_at timestamp with time zone, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE integration_status: name text, status text, last_sync_at timestamp with time zone, last_error text, updated_at timestamp with time zone
-- TABLE network_signups: id uuid, name text, email text, school text, ssa_name text, role text, message text, status text, source text, created_at timestamp with time zone
-- TABLE newsletter_subscribers: id uuid, email text, source text, created_at timestamp with time zone, segment text, phone text, sms_consent boolean
-- TABLE notifications: id uuid, user_id uuid, title text, body text, link text, read boolean, created_at timestamp with time zone
-- TABLE page_sections: id uuid, slug text, page_path text, heading text, body text, sort_order integer, published boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean
-- TABLE profiles: id uuid, full_name text, ssa_id uuid, role text, created_at timestamp with time zone, last_seen_at timestamp with time zone, invited_by uuid
-- TABLE program_interest: id uuid, program_slug text, name text, email text, school text, message text, status text, source text, created_at timestamp with time zone
-- TABLE programs_content: id uuid, slug text, title text, summary text, body text, sort_order integer, published boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean
-- TABLE projects: id uuid, title text, description text, status text, owner_id uuid, due_date date, linked_grant_id uuid, linked_event_id uuid, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE registrations: id uuid, event_slug text, created_at timestamp with time zone, full_name text, email text, gender text, birthday date, phone text, home_address text, student_status text, school text, major_profession text, linkedin_url text, attended_before boolean, dietary ARRAY, dietary_other text, emergency_contact_name text, emergency_contact_relation text, emergency_contact_phone text, needs_housing boolean, roommate_requests ARRAY, resume_url text, media_consent boolean, photo_consent boolean, liability_accepted boolean, ticket_tier text, price_cents integer, currency text, stripe_session_id text, payment_status text, extra jsonb, discount_code text
-- TABLE resources: id uuid, slug text, title text, audience text, area text, notion_url text, drive_url text, summary text, status text, year text, is_current boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone
-- TABLE second_brain_chunks: id uuid, source_id uuid, chunk_index integer, heading text, content text, fts tsvector, embedding USER-DEFINED, created_at timestamp with time zone
-- TABLE second_brain_sources: id uuid, notion_page_id text, notion_database text, title text, notion_url text, topics ARRAY, year integer, currency text, content_hash text, last_synced_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, source_type text, trust_level text, external_id text, source_url text, author text, captured_at timestamp with time zone
-- TABLE site_settings: key text, value jsonb, updated_at timestamp with time zone, updated_by uuid
-- TABLE ssa_applications: id uuid, applicant_name text, email text, school text, city text, state text, message text, status text, created_at timestamp with time zone
-- TABLE ssa_follows: id uuid, ssa_id uuid, user_id uuid, created_at timestamp with time zone
-- TABLE ssa_photos: id uuid, ssa_id uuid, url text, caption text, created_at timestamp with time zone
-- TABLE ssas: id uuid, slug text, name text, school text, city text, state text, latitude double precision, longitude double precision, instagram_handle text, contact_email text, description text, joining_instructions text, board_members jsonb, cover_photo_url text, status text, created_at timestamp with time zone, updated_at timestamp with time zone, pin text, programs_content text, members_content text, tagline text, meets_when text, meets_where text, founded_year integer, year text, is_current boolean, network_status text, leaders_confirmed boolean, last_activity_at timestamp with time zone
-- TABLE support_requests: id uuid, ssa_id uuid, request_type text, details text, status text, submitted_by uuid, created_at timestamp with time zone
-- TABLE tasks: id uuid, project_id uuid, title text, description text, status text, owner_id uuid, due_date date, linked_grant_id uuid, linked_event_id uuid, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, notion_page_id text, ssa_id uuid
-- TABLE team_members: id uuid, slug text, name text, title_role text, bio text, sort_order integer, published boolean, is_example boolean, created_at timestamp with time zone, updated_at timestamp with time zone, year text, is_current boolean
-- TABLE v_grants_due_14d: id uuid, title text, funder text, stage text, deadline date, owner_id uuid, amount numeric, days_left integer
-- TABLE v_inbox_new_help: id uuid, ssa_id uuid, category text, description text, urgency text, status text, assigned_to uuid, created_at timestamp with time zone, chapter_name text, chapter_slug text
-- TABLE v_inbox_pending_changes: id uuid, table_name text, row_id uuid, field_name text, before_json jsonb, after_json jsonb, source text, actor_kind text, status text, ssa_id uuid, changed_by uuid, created_at timestamp with time zone, notes text
-- TABLE v_tasks_overdue: id uuid, title text, status text, due_date date, owner_id uuid, project_id uuid, linked_grant_id uuid, days_overdue integer
-- TABLE wrapped_submissions: id uuid, ssa_id uuid, school_year text, events_held integer, member_count integer, seva_hours integer, biggest_moment text, senior_quote text, senior_quote_name text, photo_urls jsonb, published boolean, created_at timestamp with time zone

-- ===================== FUNCTIONS =====================

FUNCTION my_ssa:
CREATE OR REPLACE FUNCTION public.my_ssa()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select ssa_id from public.profiles where id = auth.uid();
$function$
;

FUNCTION is_admin:
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('director', 'usm_admin'));
$function$
;

FUNCTION is_director:
CREATE OR REPLACE FUNCTION public.is_director()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('director', 'usm_admin'));
$function$
;

FUNCTION is_sevadaar:
CREATE OR REPLACE FUNCTION public.is_sevadaar()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'sevadaar');
$function$
;

FUNCTION is_ssa_leader:
CREATE OR REPLACE FUNCTION public.is_ssa_leader()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'ssa_leader');
$function$
;

FUNCTION is_staff:
CREATE OR REPLACE FUNCTION public.is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('director', 'usm_admin', 'sevadaar'));
$function$
;

FUNCTION set_updated_at:
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$
;

FUNCTION content_changes_stamp_approval:
CREATE OR REPLACE FUNCTION public.content_changes_stamp_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.approved is not null and old.approved is distinct from new.approved then
    new.approved_at = coalesce(new.approved_at, now());
    new.approved_by = coalesce(new.approved_by, auth.uid());
  end if;
  return new;
end;
$function$
;

FUNCTION profiles_guard_role:
CREATE OR REPLACE FUNCTION public.profiles_guard_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'only a director can change a role' using errcode = '42501';
  end if;
  if new.ssa_id is distinct from old.ssa_id
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'only a director can change chapter affiliation' using errcode = '42501';
  end if;
  return new;
end;
$function$
;

FUNCTION my_role:
CREATE OR REPLACE FUNCTION public.my_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select role from public.profiles where id = auth.uid();
$function$
;

FUNCTION move_grant_stage:
CREATE OR REPLACE FUNCTION public.move_grant_stage(p_grant_id uuid, p_stage text)
 RETURNS grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  g public.grants;
  old_stage text;
begin
  if not public.is_admin()
     and not (
       public.is_sevadaar()
       and exists (select 1 from public.grants where id = p_grant_id and owner_id = auth.uid())
     ) then
    raise exception 'not allowed to move grant stage' using errcode = '42501';
  end if;
  select * into g from public.grants where id = p_grant_id for update;
  if not found then
    raise exception 'grant not found' using errcode = 'P0002';
  end if;
  old_stage := g.stage;
  if old_stage is distinct from p_stage then
    update public.grants set stage = p_stage, stage_changed_at = now()
      where id = p_grant_id returning * into g;
    insert into public.grant_stage_history (grant_id, from_stage, to_stage, changed_by)
      values (p_grant_id, old_stage, p_stage, auth.uid());
  end if;
  return g;
end;
$function$
;

FUNCTION apply_content_change:
CREATE OR REPLACE FUNCTION public.apply_content_change(p_change_id uuid)
 RETURNS content_changes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ch public.content_changes;
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'only a director can apply content changes' using errcode = '42501';
  end if;
  select * into ch from public.content_changes where id = p_change_id for update;
  if not found then
    raise exception 'change not found' using errcode = 'P0002';
  end if;
  if ch.status in ('applied') then
    return ch;
  end if;
  if ch.status = 'rejected' then
    raise exception 'cannot apply a rejected change';
  end if;
  if ch.row_id is null then
    raise exception 'change has no target row';
  end if;

  v := ch.after_json;

  if ch.table_name = 'chapter_page_content' then
    if ch.field_name = 'about' then
      update public.chapter_page_content set about = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'join_url' then
      update public.chapter_page_content set join_url = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'socials' then
      update public.chapter_page_content set socials = coalesce(v, '{}'::jsonb) where id = ch.row_id;
    elsif ch.field_name = 'leaders' then
      update public.chapter_page_content set leaders = coalesce(v, '[]'::jsonb) where id = ch.row_id;
    else
      raise exception 'unsupported chapter_page_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'announcements' then
    if ch.field_name = 'title' then
      update public.announcements set title = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.announcements set body = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.announcements set published = (v #>> '{}')::boolean where id = ch.row_id;
    else
      raise exception 'unsupported announcements field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'page_sections' then
    if ch.field_name = 'heading' then
      update public.page_sections set heading = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.page_sections set body = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.page_sections set published = (v #>> '{}')::boolean where id = ch.row_id;
    else
      raise exception 'unsupported page_sections field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'programs_content' then
    if ch.field_name = 'title' then
      update public.programs_content set title = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'summary' then
      update public.programs_content set summary = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.programs_content set body = v #>> '{}' where id = ch.row_id;
    else
      raise exception 'unsupported programs_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'faqs' then
    if ch.field_name = 'question' then
      update public.faqs set question = v #>> '{}' where id = ch.row_id;
    elsif ch.field_name = 'answer' then
      update public.faqs set answer = v #>> '{}' where id = ch.row_id;
    else
      raise exception 'unsupported faqs field: %', ch.field_name;
    end if;
  else
    raise exception 'unsupported table for apply: %', ch.table_name;
  end if;

  update public.content_changes
    set status = 'applied',
        approved = true,
        approved_at = coalesce(approved_at, now()),
        approved_by = coalesce(approved_by, auth.uid()),
        applied_at = now()
    where id = p_change_id
    returning * into ch;
  return ch;
end;
$function$
;

FUNCTION revert_content_change:
CREATE OR REPLACE FUNCTION public.revert_content_change(p_change_id uuid)
 RETURNS content_changes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ch public.content_changes;
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'only a director can revert content changes' using errcode = '42501';
  end if;
  select * into ch from public.content_changes where id = p_change_id for update;
  if not found then
    raise exception 'change not found' using errcode = 'P0002';
  end if;
  if ch.status <> 'applied' then
    raise exception 'only applied changes can be reverted';
  end if;
  if ch.row_id is null then
    raise exception 'change has no target row';
  end if;

  v := ch.before_json;

  if ch.table_name = 'chapter_page_content' then
    if ch.field_name = 'about' then
      update public.chapter_page_content set about = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'join_url' then
      update public.chapter_page_content set join_url = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'socials' then
      update public.chapter_page_content set socials = coalesce(v, '{}'::jsonb) where id = ch.row_id;
    elsif ch.field_name = 'leaders' then
      update public.chapter_page_content set leaders = coalesce(v, '[]'::jsonb) where id = ch.row_id;
    else
      raise exception 'unsupported chapter_page_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'announcements' then
    if ch.field_name = 'title' then
      update public.announcements set title = coalesce(v #>> '{}', title) where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.announcements set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.announcements set published = coalesce((v #>> '{}')::boolean, published) where id = ch.row_id;
    else
      raise exception 'unsupported announcements field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'page_sections' then
    if ch.field_name = 'heading' then
      update public.page_sections set heading = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.page_sections set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'published' then
      update public.page_sections set published = coalesce((v #>> '{}')::boolean, published) where id = ch.row_id;
    else
      raise exception 'unsupported page_sections field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'programs_content' then
    if ch.field_name = 'title' then
      update public.programs_content set title = coalesce(v #>> '{}', title) where id = ch.row_id;
    elsif ch.field_name = 'summary' then
      update public.programs_content set summary = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    elsif ch.field_name = 'body' then
      update public.programs_content set body = case when v is null then null else v #>> '{}' end where id = ch.row_id;
    else
      raise exception 'unsupported programs_content field: %', ch.field_name;
    end if;
  elsif ch.table_name = 'faqs' then
    if ch.field_name = 'question' then
      update public.faqs set question = coalesce(v #>> '{}', question) where id = ch.row_id;
    elsif ch.field_name = 'answer' then
      update public.faqs set answer = coalesce(v #>> '{}', answer) where id = ch.row_id;
    else
      raise exception 'unsupported faqs field: %', ch.field_name;
    end if;
  else
    raise exception 'unsupported table for revert: %', ch.table_name;
  end if;

  update public.content_changes
    set status = 'reverted', reverted_at = now()
    where id = p_change_id
    returning * into ch;
  return ch;
end;
$function$
;

FUNCTION match_second_brain_chunks:
CREATE OR REPLACE FUNCTION public.match_second_brain_chunks(query_embedding vector, match_count integer DEFAULT 8, filter_currency text DEFAULT 'Current'::text, filter_topic text DEFAULT NULL::text, query_text text DEFAULT NULL::text, include_braindumps boolean DEFAULT true)
 RETURNS TABLE(chunk_id uuid, source_id uuid, title text, source_type text, trust_level text, source_url text, notion_url text, notion_database text, author text, captured_at timestamp with time zone, topics text[], year integer, currency text, heading text, content text, similarity double precision)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with params as (
    select
      least(greatest(coalesce(match_count, 8), 1), 100) as lim,
      nullif(pg_catalog.btrim(coalesce(query_text, '')), '') as qtext
  ),
  candidates as (
    select
      c.id as c_id,
      c.source_id as c_source_id,
      s.title as s_title,
      s.source_type as s_source_type,
      s.trust_level as s_trust_level,
      coalesce(s.source_url, s.notion_url) as s_source_url,
      s.notion_url as s_notion_url,
      s.notion_database as s_notion_database,
      s.author as s_author,
      s.captured_at as s_captured_at,
      s.topics as s_topics,
      s.year as s_year,
      s.currency as s_currency,
      c.heading as c_heading,
      c.content as c_content,
      c.fts as c_fts,
      (1 - (c.embedding operator(extensions.<=>) query_embedding))::double precision as sim,
      c.embedding operator(extensions.<=>) query_embedding as dist,
      -- modest preference for verified/reviewed sources over raw braindumps
      case when s.trust_level = 'braindump' then 0.0 else 0.02 end as trust_boost_sim,
      case when s.trust_level = 'braindump' then 0.0 else 0.0002 end as trust_boost_rrf
    from public.second_brain_chunks c
    join public.second_brain_sources s on s.id = c.source_id
    where c.embedding is not null
      and (filter_currency is null or s.currency = filter_currency)
      and (filter_topic is null or filter_topic = any (s.topics))
      and (coalesce(include_braindumps, true) or s.trust_level <> 'braindump')
  ),
  semantic as (
    select cd.c_id, pg_catalog.row_number() over (order by cd.dist) as rank_ix
    from candidates cd
    order by cd.dist
    limit (select p.lim * 4 from params p)
  ),
  full_text as (
    select cd.c_id,
      pg_catalog.row_number() over (
        order by pg_catalog.ts_rank_cd(cd.c_fts, pg_catalog.websearch_to_tsquery('english'::pg_catalog.regconfig, (select p.qtext from params p))) desc
      ) as rank_ix
    from candidates cd
    where (select p.qtext from params p) is not null
      and cd.c_fts @@ pg_catalog.websearch_to_tsquery('english'::pg_catalog.regconfig, (select p.qtext from params p))
    limit (select p.lim * 4 from params p)
  )
  select
    cd.c_id,
    cd.c_source_id,
    cd.s_title,
    cd.s_source_type,
    cd.s_trust_level,
    cd.s_source_url,
    cd.s_notion_url,
    cd.s_notion_database,
    cd.s_author,
    cd.s_captured_at,
    cd.s_topics,
    cd.s_year,
    cd.s_currency,
    cd.c_heading,
    cd.c_content,
    cd.sim
  from semantic sm
  full outer join full_text ft on ft.c_id = sm.c_id
  join candidates cd on cd.c_id = coalesce(sm.c_id, ft.c_id)
  order by
    case
      when (select p.qtext from params p) is null then cd.sim + cd.trust_boost_sim
      else coalesce(1.0 / (50 + sm.rank_ix), 0.0) + coalesce(1.0 / (50 + ft.rank_ix), 0.0) + cd.trust_boost_rrf
    end desc,
    cd.sim desc
  limit (select p.lim from params p);
$function$
;

FUNCTION second_brain_check_ingest_token:
CREATE OR REPLACE FUNCTION public.second_brain_check_ingest_token(candidate text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from second_brain_private.ingest_token t
    where candidate is not null and length(candidate) = length(t.token)
      and extensions.digest(candidate, 'sha256') = extensions.digest(t.token, 'sha256')
  );
$function$
;
