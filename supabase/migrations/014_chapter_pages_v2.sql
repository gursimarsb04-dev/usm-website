-- Chapter link-in-bio page fields (v2). No personal phones, emails, or addresses.
-- Adds tagline / welcome / meeting / media / confirmation timestamp to
-- chapter_page_content, and teaches apply/revert about the new fields.

alter table public.chapter_page_content
  add column if not exists tagline text,
  add column if not exists welcome_text text,
  add column if not exists meets_when text,
  add column if not exists meets_where text,
  add column if not exists logo_url text,
  add column if not exists cover_photo_url text,
  add column if not exists last_confirmed_at timestamptz,
  -- Custom chapter host: <subdomain>.unitedsikhmovement.org (nullable).
  add column if not exists subdomain text;

-- Lowercase alphanumeric + hyphens, 2–63 chars; unique when set.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chapter_page_content_subdomain_format'
  ) then
    alter table public.chapter_page_content
      add constraint chapter_page_content_subdomain_format
      check (
        subdomain is null
        or subdomain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
      );
  end if;
end $$;

create unique index if not exists chapter_page_content_subdomain_uidx
  on public.chapter_page_content (subdomain)
  where subdomain is not null;

-- ── apply_content_change: support new chapter_page_content fields ──────────
create or replace function public.apply_content_change(p_change_id uuid)
returns public.content_changes
language plpgsql security definer set search_path = public as $$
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
  if ch.status = 'applied' then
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
    elsif ch.field_name = 'tagline' then
      update public.chapter_page_content set tagline = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'welcome_text' then
      update public.chapter_page_content set welcome_text = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'meets_when' then
      update public.chapter_page_content set meets_when = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'meets_where' then
      update public.chapter_page_content set meets_where = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'logo_url' then
      update public.chapter_page_content set logo_url = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'cover_photo_url' then
      update public.chapter_page_content set cover_photo_url = nullif(v #>> '{}', '') where id = ch.row_id;
    elsif ch.field_name = 'subdomain' then
      update public.chapter_page_content set subdomain = nullif(v #>> '{}', '') where id = ch.row_id;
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
$$;

create or replace function public.revert_content_change(p_change_id uuid)
returns public.content_changes
language plpgsql security definer set search_path = public as $$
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
    elsif ch.field_name = 'tagline' then
      update public.chapter_page_content set tagline = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'welcome_text' then
      update public.chapter_page_content set welcome_text = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'meets_when' then
      update public.chapter_page_content set meets_when = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'meets_where' then
      update public.chapter_page_content set meets_where = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'logo_url' then
      update public.chapter_page_content set logo_url = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'cover_photo_url' then
      update public.chapter_page_content set cover_photo_url = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
    elsif ch.field_name = 'subdomain' then
      update public.chapter_page_content set subdomain = nullif(coalesce(v #>> '{}', ''), '') where id = ch.row_id;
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
      update public.page_sections set heading = coalesce(v #>> '{}', heading) where id = ch.row_id;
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
$$;
