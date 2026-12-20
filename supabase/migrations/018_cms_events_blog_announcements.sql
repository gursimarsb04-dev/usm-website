-- ============================================================
-- 018: DB-driven national events, blog posts and the homepage caption
-- ============================================================
-- Lets directors change USM national events, blog posts and the homepage
-- hero caption by editing rows (directly, or through an approved Slack staged
-- update) instead of a code deploy.
--
-- NUMBERING: the live database also has migrations named `018_forms` and
-- `enable_pg_cron` that are not in this repo. This file is the next free
-- number IN THE REPO. Its name does not collide with either; apply it after
-- them.
--
-- SAFETY: additive and idempotent. Safe to re-run: `if not exists`,
-- `add column if not exists`, `drop policy if exists` before each create,
-- and seed inserts use `on conflict do nothing`, so a re-run never overwrites
-- an edit a director made in the meantime. No data is deleted.
--
-- The site keeps working before this is applied: every reader falls back to
-- the hardcoded sources in src/lib/events-catalog.ts, src/lib/blog-articles.ts,
-- src/lib/news-fallbacks.ts and src/lib/blog-drafts.ts when a table, column
-- or row is missing.
-- ============================================================


-- ------------------------------------------------------------
-- 1. events: display columns for national catalog events
-- ------------------------------------------------------------
-- Chapter calendar events keep working unchanged: every new column is
-- nullable or defaulted. A national ticketed event lives here as a row with
-- show_in_catalog = true; the app keeps those rows out of the calendar query
-- (the calendar already merges catalog events itself) so nothing shows twice.
alter table public.events
  add column if not exists slug            text,
  add column if not exists display_date    text,          -- prose date shown on the page ("Fall 2026")
  add column if not exists blurb           text,
  add column if not exists price_cents     integer,       -- 0 = free RSVP; display/fallback price when tiers is null
  add column if not exists currency        text default 'usd',
  add column if not exists tiers           jsonb,         -- [{id,label,priceCents,opensAt?,closesAt?}]
  add column if not exists discounts       jsonb,         -- [{code,label,percentOff}]
  add column if not exists register_path   text,          -- bespoke landing page, e.g. /retreat
  add column if not exists sold_out        boolean not null default false,
  add column if not exists archived        boolean not null default false,
  add column if not exists not_open_yet    boolean not null default false,
  add column if not exists flagship        boolean not null default false,
  add column if not exists show_in_catalog boolean not null default false,
  add column if not exists sort_order      integer;

create unique index if not exists events_slug_uniq on public.events (slug) where slug is not null;
create index if not exists events_show_in_catalog_idx on public.events (sort_order) where show_in_catalog;

-- Two catalog events have no confirmed date yet (13Hacks 2026 is listed as
-- "January 2026", the Leadership Retreat as "Fall 2026"). The catalog leaves
-- startsAt unset rather than guess a date, so the row must allow that too.
-- This relaxes a constraint; it removes no data. Calendar queries already
-- filter on starts_at, so a null-dated row never reaches the calendar.
alter table public.events alter column starts_at drop not null;

-- Light shape checks so a bad edit fails loudly instead of breaking a page.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'events_catalog_price_check') then
    alter table public.events add constraint events_catalog_price_check
      check (price_cents is null or price_cents >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_catalog_json_check') then
    alter table public.events add constraint events_catalog_json_check
      check ((tiers is null or jsonb_typeof(tiers) = 'array')
         and (discounts is null or jsonb_typeof(discounts) = 'array'));
  end if;
end $$;

comment on column public.events.show_in_catalog is
  'True = a USM national ticketed event shown on /events (src/lib/events-db.ts). Kept out of the calendar query, which merges the catalog itself.';
comment on column public.events.price_cents is
  'Catalog price in cents, read server-side by /api/register. Never trusted from the client.';

-- The public read policy is NOT changed: anon still sees only
-- status = ''approved'' and is_current rows (013_portal_v1.sql).


-- ------------------------------------------------------------
-- 2. blog_posts
-- ------------------------------------------------------------
create table if not exists public.blog_posts (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null,
  seo_title        text,
  author           text not null check (btrim(author) <> ''),  -- USM policy: a real byline on every post
  category         text,
  published_at     timestamptz,
  excerpt          text,
  markdown         text,          -- Markdown subset rendered by src/components/ArticleBody.tsx
  body             text[],        -- plain paragraphs (older posts); used when markdown is null
  cover_image_url  text,
  cta              jsonb,         -- {heading, body}
  faq              jsonb,         -- [{q, a, flagged}]
  sources          jsonb,         -- [string]
  internal_links   jsonb,         -- [string] site paths
  keywords         jsonb,         -- [string]
  cluster          text,
  is_humans_of_usm boolean not null default false,
  status           text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_current       boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists blog_posts_published_idx
  on public.blog_posts (published_at desc) where status = 'published' and is_current;

drop trigger if exists blog_posts_set_updated_at on public.blog_posts;
create trigger blog_posts_set_updated_at before update on public.blog_posts
  for each row execute function public.set_updated_at();

alter table public.blog_posts enable row level security;

-- Public: published, current posts only. No anon/authenticated writes.
revoke insert, update, delete on public.blog_posts from anon, authenticated;
grant select on public.blog_posts to anon, authenticated;

drop policy if exists "blog_posts public read" on public.blog_posts;
create policy "blog_posts public read" on public.blog_posts for select
  to anon, authenticated
  using (status = 'published' and is_current);

-- Directors manage everything (drafts included). The service role bypasses RLS.
drop policy if exists "blog_posts director read" on public.blog_posts;
create policy "blog_posts director read" on public.blog_posts for select
  to authenticated
  using ((select public.is_director()));

drop policy if exists "blog_posts director write" on public.blog_posts;
create policy "blog_posts director write" on public.blog_posts for all
  to authenticated
  using ((select public.is_director()))
  with check ((select public.is_director()));

-- The revoke above blocks writes from the anon/authenticated API roles; give
-- authenticated back table-level write rights so the director policy can apply.
-- RLS still limits them to directors.
grant insert, update, delete on public.blog_posts to authenticated;


-- ------------------------------------------------------------
-- 3. announcements: placement + link
-- ------------------------------------------------------------
-- placement names a fixed spot on the site (e.g. 'home_hero_caption').
-- Rows WITH a placement are site copy, not news: the app keeps them out of
-- the announcement lists (public site and the chapter portal).
alter table public.announcements
  add column if not exists placement text,
  add column if not exists link_url  text;

create index if not exists announcements_placement_idx
  on public.announcements (placement) where placement is not null;

-- The public read policy is NOT changed (012_content_currency.sql).


-- ------------------------------------------------------------
-- 4. staged_website_updates: structured, publishable changes
-- ------------------------------------------------------------
alter table public.staged_website_updates
  add column if not exists target_table   text,
  add column if not exists target_slug    text,
  add column if not exists target_payload jsonb,
  add column if not exists published_at   timestamptz,
  add column if not exists publish_error  text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'staged_website_updates_target_table_check') then
    alter table public.staged_website_updates add constraint staged_website_updates_target_table_check
      check (target_table is null or target_table in ('events', 'blog_posts', 'announcements'));
  end if;
end $$;

-- Allow the new terminal status 'published' (keeps every existing value).
alter table public.staged_website_updates drop constraint if exists staged_website_updates_status_check;
alter table public.staged_website_updates add constraint staged_website_updates_status_check
  check (status in ('pending_approval', 'approved_queued', 'edit_requested', 'published'));

-- Publishes ONE approved, queued, structured update to its target table.
--   * acts only on status = 'approved_queued' with target_table and target_payload set
--   * payload keys must be in the table's allowlist; anything else is refused
--   * upserts by slug (target_slug, or payload.slug)
--   * never publishes a blog post unless the payload itself sets status 'published'
--   * records published_at (success) or publish_error (failure) on the staged row
-- Returns {ok, id, target_table, slug} or {ok:false, error}.
create or replace function public.publish_staged_website_update(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r        public.staged_website_updates%rowtype;
  v_slug   text;
  v_bad    text[];
  v_allow  text[];
  v_cols   text;
  v_vals   text;
  p        jsonb;
  v_rowid  uuid;
begin
  select * into r from public.staged_website_updates where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'staged update not found');
  end if;
  if r.status <> 'approved_queued' then
    return jsonb_build_object('ok', false, 'error', 'status is ' || r.status || ', expected approved_queued');
  end if;
  if r.target_table is null or r.target_payload is null or jsonb_typeof(r.target_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'target_table and an object target_payload are required');
  end if;

  p := r.target_payload;
  v_slug := coalesce(nullif(btrim(r.target_slug), ''), nullif(btrim(p ->> 'slug'), ''));

  begin
    if v_slug is null then
      raise exception 'a slug is required (target_slug or payload.slug)';
    end if;

    v_allow := case r.target_table
      when 'events' then array[
        'slug', 'title', 'display_date', 'location', 'blurb', 'description', 'price_cents', 'currency',
        'tiers', 'discounts', 'register_path', 'sold_out', 'archived', 'not_open_yet', 'flagship',
        'show_in_catalog', 'sort_order', 'starts_at', 'ends_at', 'registration_url', 'cover_photo_url',
        'type', 'status', 'is_current']
      when 'blog_posts' then array[
        'slug', 'title', 'seo_title', 'author', 'category', 'published_at', 'excerpt', 'markdown', 'body',
        'cover_image_url', 'cta', 'faq', 'sources', 'internal_links', 'keywords', 'cluster',
        'is_humans_of_usm', 'status', 'is_current']
      when 'announcements' then array[
        'slug', 'title', 'body', 'starts_at', 'ends_at', 'published', 'audience', 'placement', 'link_url',
        'is_current']
    end;

    select array_agg(k) into v_bad from jsonb_object_keys(p) k where not (k = any (v_allow));
    if v_bad is not null then
      raise exception 'keys not allowed for %: %', r.target_table, array_to_string(v_bad, ', ');
    end if;

    if r.target_table = 'blog_posts' and coalesce(p ->> 'status', '') is distinct from 'published' then
      raise exception 'blog posts are only published when the payload sets "status": "published"';
    end if;

    -- Columns and values from the payload, typed by the table's own column
    -- types via jsonb_populate_record. Existing slug: UPDATE only the keys in
    -- the payload (a partial edit like {"blurb": "..."} works). New slug:
    -- INSERT, so the table's required columns must be in the payload.
    -- (A plain INSERT ... ON CONFLICT can't do partial edits: Postgres checks
    -- NOT NULL columns on the proposed insert row before it sees the conflict.)
    -- r.target_table is one of three fixed names (checked above), quoted with %I.
    p := p || jsonb_build_object('slug', v_slug);
    select string_agg(format('%I', k), ', '),
           string_agg(format('(x).%I', k), ', ')
      into v_cols, v_vals
      from jsonb_object_keys(p) k;

    execute format('select id from public.%I where slug = $1', r.target_table) into v_rowid using v_slug;
    if v_rowid is not null then
      execute format(
        'update public.%1$I t set (%2$s) = (select %3$s from (select jsonb_populate_record(null::public.%1$I, $1) as x) s)
          where t.id = $2 returning t.id', r.target_table, v_cols, v_vals)
        into v_rowid using p, v_rowid;
    else
      execute format(
        'insert into public.%1$I (%2$s) select %3$s from (select jsonb_populate_record(null::public.%1$I, $1) as x) s
          returning id', r.target_table, v_cols, v_vals)
        into v_rowid using p;
    end if;

    update public.staged_website_updates
       set status = 'published', published_at = now(), publish_error = null, target_slug = v_slug
     where id = r.id;
    return jsonb_build_object('ok', true, 'id', v_rowid, 'target_table', r.target_table, 'slug', v_slug);

  exception when others then
    update public.staged_website_updates set publish_error = sqlerrm where id = r.id;
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
end;
$$;

revoke all on function public.publish_staged_website_update(uuid) from public, anon, authenticated;
grant execute on function public.publish_staged_website_update(uuid) to service_role;


-- ------------------------------------------------------------
-- 5. Seed: today's hardcoded content, verbatim
-- ------------------------------------------------------------
-- Generated by scripts/gen-cms-seed.mjs from the TypeScript sources. Do not
-- edit by hand: change the source and re-run the script. Inserts use
-- `on conflict do nothing`, so re-running never overwrites a director's edit.
-- BEGIN GENERATED SEED

-- 5 catalog events, 37 published posts, 1 announcement.

-- Not seeded (draft: true): the-ten-sikh-gurus-timeline, what-is-the-khalsa.

-- No repo post is replaced by an import.



-- Events (src/lib/events-catalog.ts)

insert into public.events (slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, show_in_catalog, sort_order, starts_at, ends_at, ssa_id, status, is_current)
values ($cms$13hacks-2027$cms$, $cms$13Hacks 2027$cms$, $cms$January 22–24, 2027$cms$, $cms$Krutch Theater, Clark Kerr Campus, UC Berkeley$cms$, $cms$The Sikh hackathon returns to UC Berkeley for a second year. Registration opens soon.$cms$, 0, $cms$usd$cms$, null, null, null, false, false, true, true, true, 10, $cms$2027-01-22T08:00:00Z$cms$::timestamptz, $cms$2027-01-25T08:00:00Z$cms$::timestamptz, null, $cms$approved$cms$, true)
on conflict (slug) where slug is not null do nothing;

insert into public.events (slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, show_in_catalog, sort_order, starts_at, ends_at, ssa_id, status, is_current)
values ($cms$13hacks-2026$cms$, $cms$13Hacks 2026$cms$, $cms$January 2026$cms$, $cms$California$cms$, $cms$The first and largest Sikh-focused hackathon in America. Mentors from Nvidia, Tesla, Rippling, Kaiser, Accenture, and GE Healthcare.$cms$, 1500, $cms$usd$cms$, null, null, null, false, true, false, false, true, 20, null, null, null, $cms$approved$cms$, true)
on conflict (slug) where slug is not null do nothing;

insert into public.events (slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, show_in_catalog, sort_order, starts_at, ends_at, ssa_id, status, is_current)
values ($cms$leadership-retreat-2026$cms$, $cms$SSA Leadership Retreat$cms$, $cms$Fall 2026$cms$, $cms$West Coast$cms$, $cms$A retreat for SSA board members to recharge, learn from each other, and head back to campus with a plan and a sangat behind them.$cms$, 0, $cms$usd$cms$, null, null, null, false, true, false, false, true, 30, null, null, null, $cms$approved$cms$, true)
on conflict (slug) where slug is not null do nothing;

insert into public.events (slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, show_in_catalog, sort_order, starts_at, ends_at, ssa_id, status, is_current)
values ($cms$west-coast-conference-2026$cms$, $cms$West Coast Conference$cms$, $cms$November 6–8, 2026$cms$, $cms$University of Southern California$cms$, $cms$USM's West Coast conference — speakers, workshops, and sangat from across the network, hosted at USC.$cms$, 10000, $cms$usd$cms$, $cms$[{"id":"early_bird","label":"Early Bird","priceCents":10000,"closesAt":"2026-09-26T07:00:00Z"},{"id":"regular","label":"Regular","priceCents":12500,"opensAt":"2026-09-26T07:00:00Z","closesAt":"2026-10-18T07:00:00Z"},{"id":"late","label":"Late","priceCents":15000,"opensAt":"2026-10-18T07:00:00Z","closesAt":"2026-10-25T07:00:00Z"},{"id":"no_hotel","label":"No Hotel","priceCents":6000}]$cms$::jsonb, $cms$[{"code":"USC26","label":"USC","percentOff":25},{"code":"SEVA26","label":"Sevadaar","percentOff":10}]$cms$::jsonb, $cms$/west-coast-conference$cms$, false, false, false, false, true, 40, $cms$2026-11-06T18:00:00Z$cms$::timestamptz, $cms$2026-11-08T22:00:00Z$cms$::timestamptz, null, $cms$approved$cms$, true)
on conflict (slug) where slug is not null do nothing;

insert into public.events (slug, title, display_date, location, blurb, price_cents, currency, tiers, discounts, register_path, sold_out, archived, not_open_yet, flagship, show_in_catalog, sort_order, starts_at, ends_at, ssa_id, status, is_current)
values ($cms$west-coast-retreat-2026$cms$, $cms$West Coast SSA Leadership Retreat$cms$, $cms$October 23, 2026$cms$, $cms$Sierra Nevada Mountains, CA$cms$, $cms$A leadership getaway for SSA board members across the region — workshops, sangat, and recharging together in the Sierra Nevada Mountains. Space limited to 30.$cms$, 7000, $cms$usd$cms$, null, null, $cms$/retreat$cms$, false, false, false, false, true, 50, $cms$2026-10-23T16:00:00Z$cms$::timestamptz, $cms$2026-10-24T01:00:00Z$cms$::timestamptz, null, $cms$approved$cms$, true)
on conflict (slug) where slug is not null do nothing;



-- Blog posts (src/lib/blog-drafts.ts published imports, src/lib/blog-articles.ts, src/lib/news-fallbacks.ts)

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$bandi-chhor-divas-guide$cms$, $cms$Bandi Chhor Divas: A Guide for Students and Friends$cms$, $cms$Bandi Chhor Divas: A Guide for Students and Friends$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$What is Bandi Chhor Divas? The story behind the Sikh celebration, how it relates to Diwali, and how Sikh Student Associations celebrate it on campus each fall.$cms$, $cms$Every fall, your feed fills up with diyas, sweets, and fireworks. Your Hindu friends are celebrating Diwali. And your Sikh friends? Many of them are celebrating too, but they might call it something different: Bandi Chhor Divas.

If you have ever wondered what the difference is, or why your SSA is hosting a candle-lit kirtan the same week as the campus Diwali show, this guide is for you.

## The short answer

Bandi Chhor Divas ("Day of Liberation") is a Sikh celebration that falls around the same time as Diwali. It marks the release of the sixth Guru, Guru Hargobind, from imprisonment, along with 52 other princes who were freed with him, in 1619 according to Sikh tradition. Sikhs mark it with gurdwara programs, kirtan, lights, and community gatherings. [NEEDS GURSIMAR REVIEW]

## The story behind Bandi Chhor Divas

Here is the story as the BBC tells it. Sikh tradition holds that the Mughal Emperor Jahangir had imprisoned Guru Hargobind, the sixth Sikh Guru, along with 52 princes. When the Emperor agreed to release the Guru, Guru Hargobind asked that the princes be freed too. The Emperor said only those who could hold onto the Guru's cloak could leave. So Guru Hargobind had a cloak made with 52 strings, one for each prince, and every one of them walked out with him. [NEEDS GURSIMAR REVIEW]

Sikhs celebrated the Guru's return by lighting up Harmandir Sahib (the Golden Temple) in Amritsar, and the tradition of lighting it continues today. [NEEDS GURSIMAR REVIEW]

The name itself tells the story: "bandi" refers to prisoners and "chhor" to release. [NEEDS GURSIMAR REVIEW]

## Do Sikhs celebrate Diwali?

Many Sikhs celebrate around the same time as Diwali, and you may hear both names used in Sikh families. The BBC notes that Diwali is celebrated by Sikhs, Hindus, and Jains, and that for Sikhs it is especially important because of Guru Hargobind's release. Many Sikhs prefer the name Bandi Chhor Divas to emphasize the Sikh meaning of the day. How each family talks about it varies. [NEEDS GURSIMAR REVIEW]

If you are unsure what your friend calls it, just ask. "Are you celebrating Bandi Chhor Divas or Diwali this week?" is a thoughtful question.

## When is Bandi Chhor Divas?

It falls on the same day as Diwali, usually in late October or early November, following the lunar calendar. The exact date changes each year. [NEEDS GURSIMAR REVIEW]

## How Sikhs celebrate

Celebrations vary, but often include:

- **Gurdwara programs** with kirtan (singing hymns from Guru Granth Sahib Ji) [NEEDS GURSIMAR REVIEW]
- **Lighting** diyas, candles, or lights at homes and gurdwaras
- **Langar**, the free community meal
- **Fireworks** for some families. The BBC notes some Sikhs choose not to use them because of noise, pollution, and safety concerns.
- **Sweets** shared with family and friends

## How SSAs celebrate on campus

Bandi Chhor Divas is one of the most natural events for a Sikh Student Association to host each fall. A few ideas that fit the day:

- An evening **divaan or kirtan program** with lights [NEEDS GURSIMAR REVIEW]
- A **storytelling night** sharing the story of Guru Hargobind and the 52 princes, open to non-Sikh friends
- A **langar-style dinner** with a local gurdwara's help
- A **joint event** with other South Asian or interfaith groups, being clear about each community's meaning of the day
- A **seva drive** inspired by the theme of freeing others, like collecting supplies for a shelter

## Planning a Bandi Chhor Divas event: quick checklist

- **Book early.** Fall is busy on campus, and rooms near the date go fast.
- **Pick one clear format:** kirtan night, storytelling dinner, or seva drive. Doing one well beats doing three halfway.
- **Ask a gurdwara for help** with kirtan, langar, or a speaker who can tell the story. [NEEDS GURSIMAR REVIEW]
- **Check candle rules.** Many campus buildings ban open flames, so LED diyas are a safe swap.
- **Write a short explainer** for guests who have never heard of Bandi Chhor Divas.
- **Collect emails** at the door and follow up within two days.

## Tips for non-Sikh friends

- A simple "Happy Bandi Chhor Divas" is kind.
- If invited to a gurdwara program, cover your head, remove your shoes, and follow what others do.
- Ask your friend to tell you the story. Most love sharing it.

## Celebrate with USM

- **[See Bandi Chhor Divas and other upcoming events](/events)**
- **[Find your SSA](/ssas)**
- **[Start an SSA](/start-an-ssa)** and get USM's first-event playbook
- **Join the USM newsletter** in the site footer for event reminders
$cms$, null, null, null, $cms$[{"q":"What is Bandi Chhor Divas?","a":"Bandi Chhor Divas is a Sikh celebration of the release of Guru Hargobind, the sixth Guru, and 52 princes from imprisonment in 1619, according to Sikh tradition. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is Bandi Chhor Divas the same as Diwali?","a":"They fall on the same day, and many Sikhs celebrate at that time, but Bandi Chhor Divas has its own Sikh meaning centered on Guru Hargobind's release. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What does Bandi Chhor mean?","a":"It refers to the release of prisoners, often translated as \"Day of Liberation.\" [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"How do Sikhs celebrate Bandi Chhor Divas?","a":"With gurdwara programs, kirtan, lights, langar, and time with family and sangat. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"When is Bandi Chhor Divas?","a":"It falls on the same day as Diwali, usually in late October or early November, and changes yearly.","flagged":false}]$cms$::jsonb, $cms$["BBC Religions, Diwali (Sikhism): https://www.bbc.co.uk/religion/religions/sikhism/holydays/diwali.shtml","United Sikh Movement events: https://unitedsikhmovement.org/events"]$cms$::jsonb, $cms$["/news/sikh-holidays-and-gurpurabs","/news/what-is-vaisakhi","/news/the-ten-sikh-gurus-timeline","/news/what-is-langar","/events"]$cms$::jsonb, $cms$["bandi chhor divas","bandi chhor divas celebration","bandi chhor diwas","do sikhs celebrate diwali","bandi chhor divas meaning"]$cms$::jsonb, $cms$Sikh Festivals$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$flying-with-a-kirpan-or-turban-tsa-tips$cms$, $cms$Flying With a Kirpan or Turban: TSA Tips for Sikh Students$cms$, $cms$Flying With a Kirpan or Turban: TSA Tips for Sikhs$cms$, $cms$USM$cms$, $cms$Activism & News$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Flying home for break? What TSA says about kirpans and turbans, what to expect at screening, your options for private screening, and practical tips.$cms$, $cms$Thanksgiving break. Winter break. A flight to a conference or to see family. For a lot of Sikh students, airport security is the part of the trip they dread most. Will they ask me to take off my turban? What do I do with my kirpan? What if the officer does not know what either one is?

Here is what TSA's own pages say, plus practical tips so you walk up to the checkpoint prepared and calm.

This post is general information, not legal advice. Rules can change, so check TSA's site before you fly.

## The short answer

TSA does not allow kirpans in carry-on bags. They must be packed in checked baggage, sheathed or securely wrapped. You may keep a turban or other religious head covering on during screening, but it may trigger additional screening, such as a pat-down by an officer of the same sex. If an alarm cannot be resolved, you may ask to remove the head covering in a private screening area.

## Kirpans: carry-on vs. checked

TSA's "What Can I Bring?" page for kirpans says:

- **Carry-on bags: No**
- **Checked bags: Yes**
- Sharp objects in checked bags should be **sheathed or securely wrapped** to protect baggage handlers and inspectors.
- The **final decision rests with the TSA officer** at the checkpoint.

TSA's FAQ adds that religious knives, swords, and other objects are not permitted through the security checkpoint and must be packed in checked baggage.

For Sikhs who wear a kirpan as an article of faith, this is a real conflict, and many Sikhs and Sikh organizations have raised concerns about it. How you handle it is a personal decision. [NEEDS GURSIMAR REVIEW] Some practical notes:

- **Plan before you pack.** If you are flying carry-on only, think through your plan ahead of time.
- **Pack it carefully.** Use a sheath and wrap it securely in checked luggage.
- **International flights** have their own rules depending on the country and airline. Check before you go.

## Turbans and head coverings at screening

From TSA's FAQ and religion pages:

- You **may keep your head covering on** during screening.
- Head coverings and loose or bulky clothing **may get additional screening**, which can include a pat-down.
- Pat-downs are done by **an officer of the same sex**.
- If an alarm cannot be resolved with a pat-down, **you may ask to remove the head covering in a private screening area**.
- At any time, you can **request private screening** and have a **witness of your choice** present.
- If you have concerns during screening, you can **ask to speak with a supervisor**.

TSA also notes officers are trained to screen religious items with respect and care, and that you should tell an officer if you have religious items that need special handling.

## What screening may look like

A few common scenarios:

1. **You walk through and nothing happens.** It does happen.
2. **The officer asks to pat down your turban.** You can ask them to explain what they will do first.
3. **You may be asked to touch your own turban** and have your hands swabbed. Some travelers report this as an option; ask the officer. [VERIFY current TSA practice]
4. **An alarm is not resolved.** You can ask for private screening before anything is removed.

## Tips from the road

- **Arrive early.** Extra screening takes time.
- **Know your words.** "This is a religious head covering. I would like to keep it on. If you need to screen it, please explain the process, and I would like private screening if anything needs to be removed."
- **Stay calm and polite**, even if the officer is not familiar with Sikhs.
- **Ask for a supervisor** if something feels wrong.
- **Write it down afterward:** airport, time, officer names if available. TSA accepts feedback through its Contact Center.
- **Consider TSA PreCheck** if you fly often; it is a paid program, so weigh the cost.

## If something goes wrong

If you feel you were treated unfairly at screening, TSA says you can speak with a supervisor at the checkpoint and submit your concern to the TSA Contact Center. Sikh civil rights organizations such as the Sikh Coalition and SALDEF also offer know-your-rights resources for travelers. [VERIFY current resource links]

On campus, USM's advocacy program works so chapters have backing instead of having to fight issues alone. If an incident affects your SSA or campus, reach out.

## Traveling to a USM event?

If your chapter is flying to a conference or retreat together, share this post in your group chat before the trip.

- **[See upcoming USM events](/events)**
- **[Learn about USM advocacy](/programs/advocacy)**
- **[Find your SSA](/ssas)**
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"Can a Sikh carry a kirpan on a plane in the U.S.?","a":"Not in carry-on luggage. TSA says kirpans are not allowed in carry-on bags and must be packed in checked baggage, sheathed or securely wrapped.","flagged":false},{"q":"Do Sikhs have to remove their turban at TSA?","a":"No, you may keep it on. It may receive additional screening, such as a pat-down. If an alarm cannot be resolved, you may ask to remove it in a private screening area.","flagged":false},{"q":"Who does the pat-down?","a":"TSA says pat-downs are conducted by an officer of the same sex, and you can request private screening with a witness of your choice.","flagged":false},{"q":"What should I do if I am treated unfairly at TSA?","a":"Ask to speak with a supervisor at the checkpoint, and submit a concern to the TSA Contact Center afterward.","flagged":false},{"q":"Does TSA allow a kara?","a":"TSA does not list a kara as a prohibited item, but metal jewelry may set off an alarm, and the final decision rests with the officer. [VERIFY]","flagged":true}]$cms$::jsonb, $cms$["TSA, Kirpans: https://www.tsa.gov/travel/security-screening/whatcanibring/items/kirpans","TSA, Head coverings and religious items FAQ: https://www.tsa.gov/travel/frequently-asked-questions/may-i-keep-head-coverings-and-other-religious-cultural-or","TSA, Religion (TSA Cares): https://www.tsa.gov/travel/tsa-cares/religion","TSA, Frequently Asked Questions: https://www.tsa.gov/travel/frequently-asked-questions"]$cms$::jsonb, $cms$["/news/the-five-ks-of-sikhism-explained","/news/why-do-sikhs-wear-turbans","/news/what-sikh-students-wish-classmates-knew","/programs/advocacy","/events"]$cms$::jsonb, $cms$["sikh kirpan tsa","sikh kirpan airport security","can a sikh carry a kirpan on a plane","tsa turban screening","sikh tsa"]$cms$::jsonb, $cms$Sikh Rights and Accommodations$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$how-to-greet-a-sikh-friend$cms$, $cms$How to Greet a Sikh Friend (and Other Questions You Were Afraid to Ask)$cms$, $cms$How to Greet a Sikh Friend (and Other Questions)$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$How do you greet a Sikh? Common Sikh greetings like Sat Sri Akal, how to address Sikh friends, names like Singh and Kaur, and other questions classmates ask.$cms$, $cms$You just met your Sikh lab partner's family at move-in. Their grandmother smiles at you, folds her hands, and says something you did not quite catch. You smile back, nod a little too enthusiastically, and spend the rest of the day wondering what you should have said.

We have all been there. Here is a friendly guide to greetings, names, and the small questions classmates are often too shy to ask.

## The short answer

The most common Sikh greeting is "Sat Sri Akal," often said with hands pressed together. You may also hear "Waheguru Ji Ka Khalsa, Waheguru Ji Ki Fateh," especially among more observant Sikhs. With friends your own age, a regular "hi" is completely fine. With elders, saying "Sat Sri Akal" with folded hands is a warm, respectful gesture. [NEEDS GURSIMAR REVIEW]

## Common Sikh greetings

### Sat Sri Akal
This is the greeting you are most likely to hear. It is often translated as something like "Truth is the Timeless One." You can say it to anyone, any time of day. [NEEDS GURSIMAR REVIEW]

### Waheguru Ji Ka Khalsa, Waheguru Ji Ki Fateh
Often called "the Fateh," this greeting is commonly used among Sikhs, especially in gurdwaras and by Amritdhari Sikhs. It is often translated as "The Khalsa belongs to Waheguru; victory belongs to Waheguru." Our post on the Khalsa gives the background. [NEEDS GURSIMAR REVIEW]

If you are not Sikh, "Sat Sri Akal" is the easier and more common choice. If someone greets you with the Fateh, smiling and saying "Sat Sri Akal" back is a kind response. [NEEDS GURSIMAR REVIEW]

### Hands together
Many Punjabi and Sikh families greet with palms pressed together, sometimes with a slight bow of the head. You do not have to do it, but it is appreciated, especially with elders. [NEEDS GURSIMAR REVIEW]

## How to address Sikh elders

In many Punjabi families, adding **"ji"** after someone's name or title is a sign of respect, like "Auntie ji" or "Uncle ji." Your friend's parents may be happy with "Auntie" and "Uncle," which is common in many South Asian families. When unsure, ask your friend what feels right. [NEEDS GURSIMAR REVIEW]

## Names: Singh and Kaur

Many Sikhs use **Singh** (for men) and **Kaur** (for women) as a middle or last name. These names carry meaning in Sikhi and are linked to equality and identity. [NEEDS GURSIMAR REVIEW]

A few tips:

- **Do not assume all Singhs are related.** They are usually not.
- **Ask how someone wants to be addressed.** Some people go by their first name, some by a nickname, some by Singh or Kaur.
- **Learn to pronounce first names.** Names like Gurpreet, Harjot, Simran, or Jaskaran are not hard, just unfamiliar to some people. Ask once, practice, and use the name.
- **Many Sikh first names are gender-neutral.** Singh or Kaur often tells you more than the first name. [NEEDS GURSIMAR REVIEW]

## Other questions classmates ask

### Can I ask about their turban?
Usually yes, if you ask respectfully. "What does it mean to you?" works well. Never touch someone's turban. See our full guide, "Why Do Sikhs Wear Turbans?"

### Can I invite a Sikh friend to a bar or a barbecue?
Sure. Just do not assume. Some Sikhs do not drink alcohol, use tobacco, or eat meat, as a matter of religious practice, and others make different choices. Having non-alcoholic drinks and a vegetarian option is an easy way to make everyone comfortable. [NEEDS GURSIMAR REVIEW]

### Do I say "Happy Diwali"?
Many Sikhs celebrate Bandi Chhor Divas around the same time. "Happy Bandi Chhor Divas" is thoughtful, or just ask your friend what they celebrate. Our Bandi Chhor Divas guide explains why.

### What if I mess up?
You will be fine. Most Sikhs are happy that you tried. A simple "Sorry, did I say that right?" goes a long way.

## Being a good friend beyond the greeting

- Learn the basics of Sikhi. Our Sikhi 101 guide takes about five minutes.
- Show up to an SSA event: turban-tying days, kirtan nights, and langar-style dinners are usually open to everyone.
- Visit a gurdwara with your friend sometime. Our first-time visitor guide tells you what to expect.
- Speak up if someone mocks your friend's turban or name.

## Meet Sikh students on your campus

Sikh Student Associations welcome friends and allies. United Sikh Movement supports 43 SSAs across the country.

- **[Find an SSA](/ssas)**
- **[See upcoming events](/events)**
- **[Read Sikhi 101](/guides/sikhi-101)**
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"What is the most common Sikh greeting?","a":"\"Sat Sri Akal\" is the most common Sikh greeting, often said with hands pressed together. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What does Sat Sri Akal mean?","a":"It is often translated as \"Truth is the Timeless One.\" [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"How should a non-Sikh greet a Sikh?","a":"A regular hello is fine. With elders, \"Sat Sri Akal\" with folded hands is a warm, respectful greeting. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What do Singh and Kaur mean?","a":"Singh and Kaur are names many Sikh men and women use as a middle or last name, carrying meaning tied to Sikh identity and equality. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"How do I address a Sikh elder?","a":"Adding \"ji\" after a name or title, such as \"Auntie ji,\" is a common sign of respect in Punjabi families. [NEEDS GURSIMAR REVIEW]","flagged":true}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101","Greeting translations and naming practices: no external source verified yet. Gursimar to confirm or supply a source. [NEEDS GURSIMAR REVIEW]"]$cms$::jsonb, $cms$["/news/visiting-a-gurdwara-for-the-first-time","/news/why-do-sikhs-wear-turbans","/news/what-is-the-khalsa","/news/what-sikh-students-wish-classmates-knew","/guides/sikhi-101"]$cms$::jsonb, $cms$["how to greet a sikh","how to greet a sikh friend","how to address a sikh","sat sri akal meaning","how to greet a sikh person"]$cms$::jsonb, $cms$Interfaith and Allyship$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$how-to-start-a-sikh-student-association$cms$, $cms$How to Start a Sikh Student Association on Campus$cms$, $cms$How to Start a Sikh Student Association on Campus$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Step-by-step guide to starting a Sikh Student Association at your college: finding members, registering, first events, and support from USM.$cms$, $cms$You walk into your first week of college and notice there is a club for almost everything. Rock climbing. Mock trial. Three different anime groups. But when you search the student org directory for "Sikh," nothing comes up.

That moment is where a lot of Sikh Student Associations (SSAs) begin. Not with a big plan, but with one student who decides that the next Sikh freshman on campus should not have to feel that quiet surprise.

This guide walks through how to actually do it, from finding your first three members to running an event people talk about.

## The short answer

To start a Sikh Student Association, find two or three committed students, check your school's student organization registration rules, write a simple constitution, recruit a faculty or staff advisor, register the club, and host a low-pressure first event. Then connect with a national network like United Sikh Movement so you are not building everything from scratch.

## Step 1: Find your first few people

You do not need a crowd. You need a core.

- **Ask around in person.** Look for patkas, dastaars, karas, or just ask friends from your gurdwara back home who else is going to your school.
- **Post in class and dorm group chats.** A simple message works: "Anyone interested in starting a Sikh Student Association? Free chai at the first meeting."
- **Check with the local gurdwara.** Many sangats know which families have kids at nearby colleges.
- **Remember SSAs are not only for Sikhs.** Friends who are curious, supportive, or want to learn are welcome, and they often become your strongest volunteers.

Three people who show up every week beats thirty who signed a sheet once.

## Step 2: Learn your school's rules

Every campus does this differently. Look for the office of student life, student activities, or student government. Common requirements include:

- A minimum number of members (often somewhere between three and ten, but check your school)
- A faculty or staff advisor
- A written constitution or bylaws
- Officer names and contact info
- A training session for new club leaders

Write down the deadlines. Many schools only accept new organizations during certain windows each term.

## Step 3: Write a simple constitution

Your constitution does not need to be long. Most schools give you a template. Cover:

1. **Name** (for example, "[School] Sikh Student Association")
2. **Purpose**, in your own words. Something like: building community for Sikh students, sharing Sikh culture and values with campus, and doing seva together.
3. **Membership**, open to all students
4. **Officers and how they are chosen**
5. **Meetings and decision-making**
6. **How to amend the constitution**

Keep the purpose statement broad enough that future boards can grow into it.

## Step 4: Recruit an advisor

Look for a professor or staff member who is Sikh, has worked with cultural or faith groups, or simply cares about students. Send a short, respectful email explaining what you are starting and what you would need from them (usually signing forms and attending a meeting or two per term). Many advisors say yes because nobody has asked them before.

{{signup}}

## Step 5: Pick roles that match the work

At the start, keep it small:

- **President:** keeps the vision and runs meetings
- **Vice President:** backs up the president and handles campus relations
- **Treasurer:** budget, funding requests, reimbursements
- **Events/Outreach lead:** plans programming and social media

As you grow, you can add seva, education, and alumni roles.

## Step 6: Plan a first event people actually want to attend

Your first event sets the tone. Make it easy to say yes to:

- **Chai and samosas meet-and-greet.** Food is the universal RSVP.
- **"Sikhi 101" open night** for friends and classmates, led by members comfortable speaking about their own experience.
- **Turban tying table** on a campus lawn, a well-known way SSAs share Sikh identity in a hands-on, friendly way.
- **Langar-style community meal or seva drive**, done with care and, ideally, guidance from your local gurdwara. [NEEDS GURSIMAR REVIEW]

Take photos (with permission), collect emails, and follow up within 48 hours.

## Step 7: Find funding

Most schools have student government funding for registered clubs. Learn the request process early, since deadlines often come weeks before an event. Other sources include local gurdwaras, Sikh businesses, alumni, and national organizations. United Sikh Movement lists funding among the resources it provides to chapters. [VERIFY specifics of chapter funding]

## Step 8: Do not do it alone

Starting an SSA is a lot. The students who do it best usually have backup: someone who has done it before, templates that work, and a bigger community to lean on.

United Sikh Movement supports a network of 40+ Sikh Student Associations across the country with leadership retreats, regional conferences, funding, and resources. Chapters have used that support for things like opening an interfaith reflection room at UCSB with the Muslim Student Association and passing a student government resolution recognizing 1984 at UCI.

**Starting an SSA or running one that needs backup? [Apply to join the USM network](/chapters/apply) [VERIFY URL].**

## Common mistakes to avoid

- **Waiting for the perfect board.** Start with who you have.
- **Only planning big events.** Small weekly hangouts build the community that big events need.
- **Skipping the handoff.** Many clubs fade when founders graduate. Recruit first- and second-years into leadership early and keep a shared drive of passwords, templates, and contacts.
- **Burning out.** Split the work. Seva includes taking care of your team.
$cms$, null, null, $cms${"heading":"Starting an SSA? We can help","body":"Get SSA starter resources, funding tips, and updates on conferences and retreats for chapter leaders. About once a month, no spam."}$cms$::jsonb, $cms$[{"q":"How many people do I need to start a Sikh Student Association?","a":"It depends on your school. Many colleges require a small minimum number of members plus a faculty or staff advisor. Check your student activities office for the exact rule.","flagged":false},{"q":"Do you have to be Sikh to join an SSA?","a":"Most SSAs welcome all students. Friends and classmates who want to learn about Sikh culture or help with seva are usually encouraged to join.","flagged":false},{"q":"What does a Sikh Student Association do?","a":"SSAs typically build community for Sikh students, host cultural and educational events, organize seva projects, and help classmates understand Sikh identity.","flagged":false},{"q":"Can a high school start a Sikh Student Association?","a":"Yes, many high schools allow student-led cultural clubs. The steps are similar: find members, get a teacher sponsor, and follow your school's club approval process.","flagged":false},{"q":"Where can I get help starting an SSA?","a":"United Sikh Movement supports a network of 40+ SSAs with leadership training, conferences, funding, and resources. You can apply to join the network or contact contact@unitedsikhmovement.org.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Start an SSA: https://unitedsikhmovement.org/start-an-ssa","United Sikh Movement homepage (UCSB, UCI examples, 40+ chapters): https://unitedsikhmovement.org"]$cms$::jsonb, $cms$["/news/what-sikh-students-wish-classmates-knew","/news/seva-ideas-for-college-students","/events","/start-an-ssa","/impact"]$cms$::jsonb, $cms$["how to start a sikh student association","start a sikh club in college","sikh student association","SSA college","sikh club ideas"]$cms$::jsonb, $cms$Sikh student organizing (hub)$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$langar-wali-dal-for-a-campus-crowd$cms$, $cms$Langar Wali Dal for a Campus Crowd$cms$, $cms$Langar Wali Dal for a Campus Crowd: SSA Guide$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Planning a campus langar? How SSAs cook langar wali dal for a crowd: working with a gurdwara, scaling, food safety, volunteers, and serving everyone with seva.$cms$, $cms$There is a reason people get nostalgic about gurdwara dal. It is simple, warm, and somehow tastes better than anything you make at home. And if your Sikh Student Association is planning a langar-style dinner on campus, dal is probably the first thing on the menu.

This guide is about the hard part nobody tells you: cooking it for 100 or 200 classmates, in a campus setting, without chaos. It is a planning guide first and a recipe second, and the recipe section is meant to be filled in with your local gurdwara's version.

## The short answer

Langar wali dal is the lentil dish commonly served at gurdwara langar. To make it for a campus crowd, partner with a local gurdwara's kitchen sevadars for their recipe and quantities, follow your campus food safety rules, plan volunteers for cooking, serving, and cleanup, and keep the spirit of langar: free, vegetarian, and open to everyone. [NEEDS GURSIMAR REVIEW]

## First, what makes it "langar wali"?

"Langar wali dal" just means "langar-style dal," the kind served in the free community kitchen at the gurdwara. Langar is vegetarian, cooked and served by volunteers, and open to anyone. Cooking it is seva, selfless service. [NEEDS GURSIMAR REVIEW] Our post "What Is Langar?" covers the background.

Many families and gurdwaras make it with a mix of lentils simmered slowly, then finished with a tadka (spices tempered in ghee or oil). Recipes vary a lot by family and region. [VERIFY with gurdwara sevadars]

## Step 1: Talk to a gurdwara

Before you buy a single bag of lentils, call your local gurdwara. Kitchen sevadars cook for hundreds of people every week. They can help with:

- Their dal recipe, scaled for your headcount
- Large pots and equipment you may be able to borrow
- Volunteers who know the process
- Guidance on doing langar respectfully [NEEDS GURSIMAR REVIEW]

Some SSAs even cook at the gurdwara and transport the food to campus. Ask what is possible.

## Step 2: Check campus food rules

This is where many student events get stuck. Most colleges have rules about serving food at events, especially food cooked off campus. Common requirements include:

- Using an approved caterer or campus dining
- A temporary food permit
- A food handler on site
- Rules about homemade food

Ask your student activities office early, ideally six to eight weeks before the event. If home-cooked food is not allowed, ask whether a gurdwara kitchen counts, or partner with a local Punjabi restaurant that is an approved vendor.

## Step 3: Estimate quantities

Your gurdwara will know best, but here is how to think about it:

- **RSVPs plus a buffer.** Free food events usually draw walk-ins.
- **One main plus sides.** Dal, a sabzi, rice or roti, and something sweet like kheer is a common langar-style spread. [VERIFY]
- **Keep it simple** for your first event. One great dal beats five rushed dishes.

## Step 4: The recipe

**Ingredients and method:** to be supplied by your partner gurdwara's sevadars or Gursimar. We are intentionally not publishing a recipe we have not tested and sourced. [VERIFY]

Placeholder structure for the final recipe:

1. Lentils used and soaking time
2. Cooking time and method for a large batch
3. Tadka ingredients
4. Quantities per 50 people
5. Holding temperature and serving tips

## Step 5: Volunteers and roles

| Role | What they do |
|---|---|
| Kitchen lead | Coordinates with the gurdwara and runs cooking |
| Food safety lead | Handles permits, gloves, temperatures |
| Setup crew | Mats or tables, signage, serving station |
| Servers | Walk the rows or staff the line |
| Welcome table | Greets guests, explains langar, collects emails |
| Cleanup crew | Leaves the space better than you found it |

Servers usually cover their heads and wear gloves. Brief volunteers on how to explain langar to first-time guests. [NEEDS GURSIMAR REVIEW]

## Step 6: Serving the langar way

- **Everyone eats the same food**, together.
- **Seating on the floor in rows** is traditional. If your venue or guests need it, chairs are fine. [NEEDS GURSIMAR REVIEW]
- **Free for all.** No tickets, no pricing tiers. A donation box is optional.
- **No waste.** Encourage guests to take what they will eat.

## Step 7: After the event

- Thank the gurdwara and volunteers publicly.
- Post photos (with permission).
- Email everyone who signed in with your next event.
- Write down what worked for next year's board.

## Want help planning?

USM's starter kit for new chapters includes a first-event playbook and a funding guide. If you are running an established SSA, check the USM events calendar for ideas from other chapters.

- **[Start an SSA](/start-an-ssa)**
- **[See upcoming events](/events)**
- **[Find your SSA](/ssas)**
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"What is langar wali dal?","a":"Langar wali dal is the lentil dish commonly served at gurdwara langar, the free community meal. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can student groups serve langar on campus?","a":"Many SSAs host langar-style meals. Check your campus food safety rules first, since many schools require approved vendors or permits.","flagged":false},{"q":"How much dal do I need for 100 people?","a":"It depends on the recipe and menu. Ask your local gurdwara's kitchen sevadars, who cook for large crowds regularly. [VERIFY]","flagged":true},{"q":"Is langar always vegetarian?","a":"Yes, langar is served as a vegetarian meal so everyone can eat it. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Do I need to be Sikh to help cook langar?","a":"Volunteers of many backgrounds help with langar seva. Ask your gurdwara or SSA how to get involved. [NEEDS GURSIMAR REVIEW]","flagged":true}]$cms$::jsonb, $cms$["BBC Bitesize, A visit to a gurdwara: https://www.bbc.co.uk/bitesize/articles/zv7fsk7","BBC Teach, The Gurdwara: https://www.bbc.co.uk/teach/class-clips-video/articles/z4qc8xs","United Sikh Movement, Start an SSA: https://unitedsikhmovement.org/start-an-ssa"]$cms$::jsonb, $cms$["/news/what-is-langar","/news/seva-ideas-for-college-students","/news/how-to-start-a-sikh-student-association","/news/visiting-a-gurdwara-for-the-first-time","/start-an-ssa"]$cms$::jsonb, $cms$["langar dal recipe","langar wali dal recipe","gurudwara langar recipes","langar recipes","langar food recipes"]$cms$::jsonb, $cms$Langar Kitchen for Students$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-scholarships$cms$, $cms$Scholarships for Sikh Students in the U.S.$cms$, $cms$Scholarships for Sikh Students in the U.S.$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Scholarships, grants, and interest-free loans for Sikh students in the U.S., plus tips for a stronger application and free LSAT prep from USM. Updated guide.$cms$, $cms$College is expensive. Between tuition, books, rent, and that one textbook that costs more than your flight home, it adds up fast. And most general scholarship databases bury the awards built specifically for students like you.

This guide pulls together the scholarships, grants, and interest-free loans created for Sikh students in the United States, plus practical advice for making your application stand out.

**One rule before you start:** amounts, eligibility, and deadlines change every year. Treat this as a map, and always confirm details on each official site before you apply.

## The short answer

Scholarships and aid for Sikh students in the U.S. include the Sikh Education Fund (Association of Sikh Professionals), the 5Rivers Foundation Scholarship, SALDEF scholarships, the Sikh Human Development Foundation's USA program, and the Sikh Scholarship Fund. Apply to several, be specific about your seva and leadership, and confirm every deadline on the official site. [VERIFY all current details]

## Scholarships and aid for Sikh students

### Sikh Education Fund (Association of Sikh Professionals)
A long-running program of the Association of Sikh Professionals that has helped Sikh students at U.S. colleges and universities. It is known for offering both scholarships and interest-free loans, with repaid funds supporting the next students. Confirm current offerings, eligibility, and deadlines on the organization's official site before you apply.

Current award amounts, loan terms, and eligibility rules should be confirmed on the official site. [VERIFY]

**Good fit if:** you are at a U.S. college and could use a grant or an interest-free loan.

### 5Rivers Foundation Scholarship
The 5Rivers Foundation has offered scholarship grants to Sikh students attending or planning to attend an accredited U.S. undergraduate or graduate program. Confirm current amounts, GPA requirements, income caps, and renewal rules on the official site before you apply.

Published criteria have included a minimum 2.5 GPA, a family income cap, and grants of up to $5,000; awards are not renewable, but past recipients can reapply. [VERIFY]

**Good fit if:** you have financial need and are enrolled or about to enroll in a U.S. program.

### SALDEF scholarships
SALDEF, the Sikh American Legal Defense and Education Fund, has offered scholarships to Sikh American students. Look for awards that emphasize academic merit and financial need, and confirm current criteria on SALDEF's site.

Confirm current award amounts, eligibility, and deadlines on the official site. [VERIFY]

**Good fit if:** you have a strong academic record and a clear story about your field.

### Sikh Human Development Foundation (USA)
Best known for scholarships in Punjab, the foundation also lists a USA scholarship program. Treat the USA listing as a lead to confirm, not as a guarantee that a cycle is open right now.

Confirm current eligibility, amounts, and deadlines on the foundation's official site. [VERIFY]

### Sikh Scholarship Fund
Supports Sikh students who show academic excellence, leadership potential, and commitment to community service. Use it as one more award to research alongside the others on this list.

Confirm current criteria, amounts, and deadlines on the official site. [VERIFY]

{{signup}}

## Money for your SSA, too

If you are on a Sikh Student Association board, there is funding for your chapter as well. Organizations such as the Sikh Coalition have run grants that support SSA programming like Sikh Awareness Week, leadership workshops, and seva projects. Watch for the next round and confirm details on the grantmaker's site. [VERIFY]

And if your school does not have an SSA yet, USM's starter kit includes a funding guide.

## How to write a stronger application

Sikh-specific scholarships are often read by people who care about the community. That changes what "strong" looks like.

1. **Be specific about seva.** "I volunteer at the gurdwara" is common. What did you actually do, for how long, and what changed because of it?
2. **Connect your field to your values.** Why law, medicine, engineering, or teaching? What does Sikhi have to do with it? Reviewers want to see you have thought about it. [NEEDS GURSIMAR REVIEW]
3. **Show leadership, not titles.** Being SSA president matters less than what your SSA did while you led it.
4. **Ask for recommendations early.** Give recommenders at least three weeks and a short summary of what you would like them to mention.
5. **Reuse, then tailor.** Write one strong core essay about your story, then adapt the opening and closing for each award.
6. **Apply to more than one.** Individual awards can be small. Several together can change a year.

## A simple scholarship tracker

Make a spreadsheet with these columns: award name, link, amount, deadline, eligibility, documents needed, recommenders, status. Check it every Sunday. It sounds boring. It works.

## Other ways to lower the cost of your future

Some of the biggest costs come after college: test prep, applications, and grad school. USM offers free LSAT mentoring and prep in partnership with the Sikh Legal Society, led by Sikhs who scored in the 97th percentile and above. No course fee, no upsell.

## Know a scholarship we missed?

This guide is updated as we learn about new awards. If you run or know a scholarship for Sikh students in the U.S., let us know at contact@unitedsikhmovement.org.

## Stay in the loop

- **Join the USM newsletter** using the signup just below. We share new Sikh scholarships and deadlines with the list.
- **[Free LSAT mentoring](/news/free-lsat-mentoring)**
- **[Find your SSA](/ssas)** or **[start one](/start-an-ssa)**
- **[Support Sikh students: donate](/donate)**
$cms$, null, null, $cms${"heading":"Get new Sikh scholarships in your inbox","body":"We send new Sikh scholarships, grants, and deadlines to the USM list, along with events and opportunities for Sikh students. About once a month, no spam."}$cms$::jsonb, $cms$[{"q":"Are there scholarships specifically for Sikh students in the U.S.?","a":"Yes. Examples include the Sikh Education Fund, the 5Rivers Foundation Scholarship, SALDEF scholarships, the Sikh Human Development Foundation USA program, and the Sikh Scholarship Fund. Confirm current details on each official site. [VERIFY]","flagged":true},{"q":"Do Sikh scholarships require financial need?","a":"Some do. For example, 5Rivers has published a family income cap, and SALDEF has looked at both merit and need. Check each award's criteria. [VERIFY]","flagged":true},{"q":"Are there interest-free loans for Sikh students?","a":"Yes. The Sikh Education Fund has offered interest-free loans to Sikh students at U.S. colleges, repaid after graduation. [VERIFY]","flagged":true},{"q":"How can I make my Sikh scholarship application stronger?","a":"Be specific about your seva, connect your field to your values, show what you accomplished as a leader, and ask for recommendations early.","flagged":false},{"q":"Is there free LSAT prep for Sikh students?","a":"Yes. USM and the Sikh Legal Society offer free LSAT mentoring led by Sikhs who scored in the 97th percentile and above.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Scholarships for Sikh Students in the U.S. (existing post, source of award summaries): https://unitedsikhmovement.org/news/sikh-scholarships","United Sikh Movement, Free LSAT mentoring: https://unitedsikhmovement.org/news/free-lsat-mentoring","Award organizations: add each official link from the existing post before publishing. [VERIFY]"]$cms$::jsonb, $cms$["/news/free-lsat-mentoring","/news/how-to-start-a-sikh-student-association","/news/seva-ideas-for-college-students","/news/sikh-in-college","/donate"]$cms$::jsonb, $cms$["scholarships for sikh students in usa","sikh scholarships usa","sikh student scholarships","sikh foundation scholarships","scholarships for sikh students"]$cms$::jsonb, $cms$Scholarships and Admissions$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$seva-ideas-for-college-students$cms$, $cms$15 Seva and Volunteer Ideas for College Students$cms$, $cms$15 Seva and Volunteer Ideas for College Students$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Practical seva and volunteer ideas for college students and SSAs, from one-hour projects to semester-long service, with tips to organize them.$cms$, $cms$Between classes, work, and trying to sleep more than five hours, "do more service" can feel like one more thing on a list. But some of the best memories students have from college come from the afternoon they spent packing meals with friends, or the night they cooked for a hundred people and somehow it all worked out.

In Sikhi, seva means selfless service, done without expecting anything back. [NEEDS GURSIMAR REVIEW] You do not need to be Sikh to use these ideas. They work for any student group that wants to show up for others.

## The short answer

Good seva ideas for college students include campus food drives, community meals, tutoring local kids, cleaning up parks, supporting shelters, organizing blood drives, and partnering with local gurdwaras or nonprofits. Start with projects that fit your group's time and size, partner with organizations that already know the community's needs, and make it a regular habit instead of a one-time event.

## Quick seva (1-2 hours)

1. **Campus food pantry shift.** Many campuses run a food pantry for students. Sign your group up for a recurring shift.
2. **Care kit packing night.** Assemble hygiene kits (socks, toothbrushes, snacks) for a local shelter. Ask the shelter what they need first.
3. **Thank-you cards for campus workers.** Dining, custodial, and facilities staff keep campus running. Write cards and deliver them with snacks.
4. **Park or beach cleanup.** Grab gloves and bags and pick a spot. Many cities provide supplies for registered volunteer groups.
5. **Study break chai table.** Hand out free chai during finals week. Small, warm, and a great way for people to meet your club.

## Medium seva (half day or recurring weekly)

6. **Tutor local students.** Partner with a nearby school or library homework program.
7. **Shelter or soup kitchen meal service.** Serve a meal monthly as a group.
8. **Blood drive.** Work with your campus health center or a blood bank to host one.
9. **Gurdwara seva day.** Help with langar prep, cleaning, or kids' programs at a local gurdwara, coordinated with the gurdwara's sevadars. [NEEDS GURSIMAR REVIEW]
10. **Senior center visits.** Play cards, help with tech questions, or just talk.

## Big seva (semester projects)

11. **Campus langar or community meal.** Cook and serve a free meal open to everyone on campus. This is a powerful way to share the idea of equality and service, and it takes planning: food safety rules, a venue, volunteers, and cleanup. [NEEDS GURSIMAR REVIEW]
12. **Winter coat or blanket drive.** Run it across multiple clubs and dorms for bigger impact.
13. **Disaster relief fundraiser.** Partner with an established relief organization so money goes where it is needed.
14. **Mentorship for younger students.** Pair college members with high schoolers to help with applications and the transition to college.
15. **Service trip.** Spend a break serving with a community. United Sikh Movement runs a program where diaspora students go to Punjab, listen first to village leaders, families, and educators, and then build projects designed to last.

## How to organize seva so it actually happens

**Ask before you give.** The most useful service starts with asking the organization or community what they need. A shelter might need volunteers on Tuesday mornings far more than another box of donated clothes.

**Make it recurring.** One big event is great. A monthly shift that people can count on is better, for the community and for building your club.

**Lower the barrier.** Share the time, place, what to wear, and whether food is provided. Offer rides. Make it easy for a first-year who does not know anyone yet.

**Split the roles.** One person coordinates with the partner, one handles sign-ups, one handles supplies, one takes photos (with permission).

**Reflect together.** Spend ten minutes afterward talking about what people noticed. That is where a project turns into a value people carry with them.

**Check your campus rules.** Food events, fundraising, and off-campus travel often need approval from student life. Ask early.

## Why seva builds stronger student groups

Clubs that only meet for meetings tend to fade. Groups that serve together build trust fast, because working side by side on something that matters is a different kind of bonding. It is also one of the most natural ways to welcome classmates who are curious about your community.

## Get support from USM

United Sikh Movement supports 40+ Sikh Student Associations nationwide, with leadership retreats, regional conferences, funding, and resources, and runs service programs like its Punjab trip, where Gurmat meets real seva.

- **[Join the USM email list](/join) [VERIFY URL]** to hear about seva programs and events
- **[Bring your SSA into the network](/chapters/apply) [VERIFY URL]**
- **[Learn about the Punjab program](/punjab) [VERIFY URL]**
$cms$, null, null, null, $cms$[{"q":"What does seva mean?","a":"Seva is a Sikh concept usually translated as selfless service: helping others without expecting anything in return. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What are easy volunteer ideas for college students?","a":"Easy options include campus food pantry shifts, hygiene kit packing, park cleanups, thank-you cards for campus workers, and finals week chai or snack tables.","flagged":false},{"q":"How can a student club organize a service project?","a":"Pick a partner organization, ask what they need, set a date and roles, publicize clearly, check campus approval rules, and follow up with a short reflection.","flagged":false},{"q":"Can non-Sikhs do seva?","a":"Seva ideas like these are open to anyone who wants to serve others, and many SSA service events welcome all students. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Does United Sikh Movement run service programs?","a":"Yes. USM runs a program where diaspora students travel to Punjab to listen to local communities and build lasting, community-informed projects, alongside supporting chapter-level service through its SSA network.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Khudrang Roots: https://unitedsikhmovement.org/programs/khudrang-roots","United Sikh Movement homepage: https://unitedsikhmovement.org"]$cms$::jsonb, $cms$["/news/how-to-start-a-sikh-student-association","/news/what-sikh-students-wish-classmates-knew","/events"]$cms$::jsonb, $cms$["seva ideas","volunteer ideas for college students","sikh seva projects","service projects for student organizations","volunteering ideas for student clubs"]$cms$::jsonb, $cms$Seva and service (hub)$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-holidays-and-gurpurabs$cms$, $cms$Sikh Holidays and Gurpurabs: A Student Calendar$cms$, $cms$Sikh Holidays and Gurpurabs: A Student Calendar$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$What is a Gurpurab? A student guide to major Sikh holidays and Gurpurabs, how they are celebrated, and how SSAs plan around them in the school year.$cms$, $cms$You are building your semester calendar. Exams, project deadlines, that one 8 a.m. you will definitely regret. If you are a Sikh student, or a friend, RA, or professor who wants to be thoughtful, it helps to know when the major Sikh observances fall.

Here is a plain guide to Gurpurabs and other key Sikh holidays, and how Sikh Student Associations plan around them.

## The short answer

A Gurpurab is a Sikh celebration connected to the life of a Guru, such as a birth anniversary or martyrdom. The most widely celebrated include Guru Nanak's birthday, Guru Gobind Singh's birthday, the martyrdom of Guru Arjan, and the martyrdom of Guru Tegh Bahadur. Other major Sikh observances include Vaisakhi and Bandi Chhor Divas. [NEEDS GURSIMAR REVIEW]

## What does Gurpurab mean?

"Gurpurab" (also spelled Gurpurb) refers to festivals associated with the lives of the Gurus. The BBC describes them as happy occasions celebrated enthusiastically by Sikhs. [NEEDS GURSIMAR REVIEW]

## Major Gurpurabs

The BBC lists these as the most important Gurpurabs:

| Gurpurab | Usually falls |
|---|---|
| Birthday of Guru Nanak, founder of Sikhi | November (some observe in April) |
| Birthday of Guru Gobind Singh, founder of the Khalsa | January (dates vary) |
| Martyrdom of Guru Arjan | June |
| Martyrdom of Guru Tegh Bahadur | November or December |

[NEEDS GURSIMAR REVIEW] Dates shift year to year because of the calendar used, and different Sikh organizations publish different calendars, so check with your local gurdwara for exact dates. [NEEDS GURSIMAR REVIEW]

## Other key Sikh observances

- **Vaisakhi** (April 13 or 14): marks the founding of the Khalsa in 1699. See our Vaisakhi guide. [NEEDS GURSIMAR REVIEW]
- **Bandi Chhor Divas** (same day as Diwali, October or November): marks Guru Hargobind's release from prison with 52 princes. See our Bandi Chhor Divas guide. [NEEDS GURSIMAR REVIEW]

Many Sikh students also observe remembrance days, such as the anniversary of 1984. Our upcoming post on 1984 remembrance on campus covers how SSAs approach that respectfully. [NEEDS GURSIMAR REVIEW]

## How Gurpurabs are celebrated

According to the BBC, common traditions include: [NEEDS GURSIMAR REVIEW]

- **Akhand Path:** a complete, continuous reading of Guru Granth Sahib Ji, taking about 48 hours and finishing on the day of the Gurpurab
- **Decorated gurdwaras** with flowers, flags, and lights
- **Kirtan**, poems in praise of the Gurus, and talks
- **Processions** led by five Sikhs representing the Panj Piare
- **Karah Parshad** (a sweet blessed food) and **langar** for everyone

## Planning your semester as a Sikh student

- **Check dates in August and January** and add them to your calendar.
- **Email professors early** if an observance conflicts with an exam. Many schools have religious accommodation policies. Ask your dean of students office how yours works.
- **Plan with your SSA.** Fall usually includes Bandi Chhor Divas and Guru Nanak's Gurpurab. Spring usually includes Vaisakhi.
- **Find a gurdwara near campus** if you are far from home.

## Ideas for SSAs

- **Gurpurab kirtan night** on campus [NEEDS GURSIMAR REVIEW]
- **Group trip to a local gurdwara** for the program and langar
- **"Who was Guru Nanak?" story night** for classmates [NEEDS GURSIMAR REVIEW]
- **Seva project** on or around the Gurpurab
- **Shared semester calendar** of Sikh observances posted for members and campus staff

## A note on dates and calendars

You may notice that two websites, or two gurdwaras, list different dates for the same Gurpurab. That is normal. Dates are tied to a calendar that does not line up neatly with the one on your phone, and Sikh organizations have discussed different calendar systems over the years. [NEEDS GURSIMAR REVIEW] The practical move for students is simple: pick the gurdwara you actually attend, follow its calendar, and share those dates with your SSA and professors.

## How to ask a professor for an accommodation

A short, polite email works best. Something like:

"Hi Professor ___, I am a Sikh student and [date] is [observance], which I observe with my family and community. Would it be possible to [take the quiz on a different day / submit the assignment early]? Thank you for considering it."

Send it early in the term, keep it brief, and follow your school's official process if it has one.

## For RAs, professors, and friends

- Ask Sikh students which observances matter to them. Not everyone marks every day the same way.
- Avoid scheduling required events on major observances when you can.
- A simple "Happy Gurpurab" goes a long way.

## Celebrate with USM

- **[See upcoming events](/events)**, including divaan and kirtan programs from SSAs across the network
- **[Find your SSA](/ssas)**
- **[Start an SSA](/start-an-ssa)** if your campus does not have one
- **Join the USM newsletter** in the site footer for event reminders
$cms$, null, null, null, $cms$[{"q":"What is a Gurpurab?","a":"A Gurpurab is a Sikh celebration associated with the life of a Guru, such as a birth anniversary or martyrdom. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What are the main Sikh holidays?","a":"Major Sikh observances include Vaisakhi, Bandi Chhor Divas, and Gurpurabs such as Guru Nanak's and Guru Gobind Singh's birthdays and the martyrdoms of Guru Arjan and Guru Tegh Bahadur. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"How do Sikhs celebrate Gurpurab?","a":"With an Akhand Path, kirtan, decorated gurdwaras, processions, Karah Parshad, and langar. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"When is Guru Nanak's Gurpurab?","a":"It is commonly celebrated in November, with dates that change each year. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can students get religious accommodations for Sikh holidays?","a":"Many colleges have religious accommodation policies. Check with your dean of students or student affairs office.","flagged":false}]$cms$::jsonb, $cms$["BBC Religions, Gurpurbs: https://www.bbc.co.uk/religion/religions/sikhism/holydays/gurpurbs.shtml","BBC Religions, Vaisakhi: https://www.bbc.co.uk/religion/religions/sikhism/holydays/vaisakhi.shtml","BBC Religions, Diwali (Sikhism): https://www.bbc.co.uk/religion/religions/sikhism/holydays/diwali.shtml"]$cms$::jsonb, $cms$["/news/what-is-vaisakhi","/news/bandi-chhor-divas-guide","/news/the-ten-sikh-gurus-timeline","/news/what-is-langar","/events"]$cms$::jsonb, $cms$["what is gurpurab","gurpurab meaning","sikh holidays","sikh holidays calendar","sikh festivals"]$cms$::jsonb, $cms$Sikh Festivals$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-muslim-or-hindu$cms$, $cms$Sikh, Muslim, or Hindu? Clearing Up a Common Mix-Up$cms$, $cms$Sikh, Muslim, or Hindu? Clearing Up a Common Mix-Up$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Is Sikhism part of Islam or Hinduism? No. A respectful guide to Sikhi as its own religion, why the mix-up happens, and why it matters on campus.$cms$, $cms$Ask almost any Sikh student and they will have a story. Someone greeted them with "As-salamu alaykum" on the first day of class. A substitute teacher asked if their turban was "a Hindu thing." A stranger yelled something at them in a parking lot that was clearly meant for someone else.

None of these moments are rare, and most come from simple confusion. This post clears it up, respectfully, for anyone who has wondered.

## The short answer

Sikhism (Sikhi) is its own religion. It is not a branch of Islam or of Hinduism. Sikhi began in the Punjab region of South Asia in the late 15th century with Guru Nanak Sahib, and it has its own scripture, the Guru Granth Sahib Ji, its own Gurus, and its own practices. [NEEDS GURSIMAR REVIEW]

## Is Sikhism part of Islam?

No. Sikhi and Islam are separate, distinct religions with different scriptures, founders, and practices. Sikhi began in Punjab in the late 15th century with Guru Nanak Sahib. Islam began in 7th-century Arabia. [NEEDS GURSIMAR REVIEW]

## Is Sikhism part of Hinduism?

No. The BBC describes Guru Nanak as teaching, around 1500 CE, a faith that was quite distinct from Hinduism and Islam, the main religions of the region at the time. Sikhi grew in the same part of the world as Hinduism, and the communities share a lot of history, language, and culture in Punjab, but Sikhi is a separate religion. [NEEDS GURSIMAR REVIEW]

## So what is Sikhi, briefly?

From USM's Sikhi 101 guide:

- Sikhi is monotheistic: Sikhs believe in one universal, formless Divine present in all of creation. [NEEDS GURSIMAR REVIEW]
- Sikh teaching emphasizes remembering the Divine, earning an honest living, and sharing with others. [NEEDS GURSIMAR REVIEW]
- It affirms the equality of all people, a teaching expressed in practices like langar, the free community kitchen open to anyone. [NEEDS GURSIMAR REVIEW]
- Sikhi was shaped by ten living Gurus, and the scripture, Guru Granth Sahib Ji, is regarded by Sikhs as the eternal Guru. [NEEDS GURSIMAR REVIEW]

## Why does the mix-up happen?

A few reasons:

- **Appearance.** Many Sikhs wear a turban and keep a beard. In North America, many people associate turbans with other groups, even though, as USM's Sikhi 101 notes, the great majority of turban-wearers in the region are Sikh.
- **Shared region and culture.** Sikhs, Hindus, and Muslims all have deep roots in South Asia, and Punjabi culture is shared across communities.
- **Not much school coverage.** Many students never learn about Sikhi in class.

## Why it matters

This is not just trivia. Sikhs in North America have been targeted in hate crimes by attackers who mistook them for Muslims.

But let's be clear on the principle, because it matters: **violence or harassment targeting anyone based on faith or appearance is wrong**, whether the person is Sikh, Muslim, Hindu, or of any other background. Clearing up the confusion is about accuracy. It is never about pushing harm onto another community.

Many SSAs build friendships and partnerships with Muslim Student Associations and other faith groups on campus. One example: at UCSB, the SSA and MSA worked together to open an interfaith reflection room.

## How to talk about this with classmates

If you are a Sikh student who gets asked about this a lot, here are a few lines students use:

- "I'm Sikh. It's its own religion, from Punjab. Happy to tell you more."
- "Close! A lot of people think that. Sikhi is separate from Islam and Hinduism."
- "The turban is a Sikh article of faith for me." [NEEDS GURSIMAR REVIEW]

If you are a non-Sikh classmate who made the mistake: it is fine. Say "thanks for telling me," and maybe ask a follow-up question. That is how people learn.

## How campuses can help

- Include Sikhi in interfaith programming and religious calendars.
- Train staff on basic religious literacy. USM advocacy has worked on Sikh awareness trainings for campus administrators.
- Support student-led events like Sikh Awareness Weeks and turban-tying days.

## Learn more and meet Sikh students

- **[Read Sikhi 101](/guides/sikhi-101)** for the basics in plain language
- **[Find an SSA near you](/ssas)**
- **[See upcoming events](/events)**
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"Is Sikhism a branch of Islam?","a":"No. Sikhi and Islam are separate religions with different scriptures, founders, and practices. Sikhi began in Punjab in the late 15th century; Islam began in 7th-century Arabia. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is Sikhism a sect of Hinduism?","a":"No. Sikhi is its own religion, founded by Guru Nanak around 1500 CE as a faith distinct from Hinduism and Islam. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Why are Sikhs mistaken for Muslims?","a":"Mostly because of the turban and beard, which many people in North America wrongly associate with other groups.","flagged":false},{"q":"Who founded Sikhism?","a":"Sikhi began with Guru Nanak Sahib in the Punjab region of South Asia in the late 15th century. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is the Sikh holy book?","a":"The Guru Granth Sahib Ji, which Sikhs regard as the eternal Guru. [NEEDS GURSIMAR REVIEW]","flagged":true}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101","BBC Religions, Sikhism history: https://www.bbc.co.uk/religion/religions/sikhism/history/history_1.shtml","United Sikh Movement homepage (UCSB reflection room, advocacy trainings): https://unitedsikhmovement.org"]$cms$::jsonb, $cms$["/guides/sikhi-101","/news/why-do-sikhs-wear-turbans","/news/the-ten-sikh-gurus-timeline","/news/what-sikh-students-wish-classmates-knew","/programs/advocacy"]$cms$::jsonb, $cms$["is sikhism muslim","is sikhism hindu","sikh vs muslim","sikh vs hindu","difference between sikh and muslim"]$cms$::jsonb, $cms$Sikh Identity$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$the-five-ks-of-sikhism-explained$cms$, $cms$The Five Ks of Sikhism, Explained for Students$cms$, $cms$The Five Ks of Sikhism, Explained for Students$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$What are the Five Ks of Sikhism? A clear guide to kesh, kangha, kara, kachhera, and kirpan for students and classmates, plus how to be respectful on campus.$cms$, $cms$You might have noticed a steel bracelet on a friend's wrist and assumed it was jewelry. Or heard the word "kirpan" in a news story and wondered what it actually is. These are two of the Five Ks, and once you understand them, a lot about Sikh identity starts to make sense.

This guide walks through each one in plain language. It is a starting point. If you have a Sikh friend, their own experience is the best teacher.

## The short answer

The Five Ks are five articles of faith worn by initiated (Amritdhari) Sikhs. Each begins with the letter K in Punjabi: kesh (uncut hair), kangha (a small wooden comb), kara (a steel bracelet), kachhera (a specific undergarment), and kirpan (a small ceremonial sword). [NEEDS GURSIMAR REVIEW]

## Who wears the Five Ks?

Sikhs who take Amrit, the Sikh initiation ceremony, commit to a code of conduct that includes wearing the Five Ks and keeping daily prayer. Not every Sikh is initiated. Many Sikhs wear some of the Ks, like a kara or uncut hair, without having taken Amrit. Sikhs practice across a spectrum, and identity is not limited to those who are initiated. [NEEDS GURSIMAR REVIEW]

The Five Ks are connected to the Khalsa, established in 1699 by Guru Gobind Singh Ji, the tenth Guru. Our post on the Khalsa tells that story. [NEEDS GURSIMAR REVIEW]

## 1. Kesh: uncut hair

Kesh means uncut hair. Many Sikhs keep their hair and beards uncut, and many cover their hair with a turban (dastaar). [NEEDS GURSIMAR REVIEW]

This is why questions like "do Sikhs cut their hair?" come up so often in search. The honest answer is that it depends on the person and how they practice. For Sikhs who keep kesh, it is a commitment, not a style choice. [NEEDS GURSIMAR REVIEW]

## 2. Kangha: a small wooden comb

The kangha is a small wooden comb, usually kept in the hair. It is connected to caring for kesh. [NEEDS GURSIMAR REVIEW]

## 3. Kara: a steel bracelet

The kara is a steel bracelet worn on the wrist. It is probably the K you are most likely to notice on campus, since many Sikhs wear one whether or not they are initiated. [NEEDS GURSIMAR REVIEW]

If you see a kara, it is not a fashion bracelet, so it is kind to avoid comments like "cool bangle."

## 4. Kachhera: a specific undergarment

The kachhera is a specific undergarment. It is part of the Five Ks, though you obviously will not see it. [NEEDS GURSIMAR REVIEW]

## 5. Kirpan: a small ceremonial sword

The kirpan is the most misunderstood of the Five Ks. It is a religious article that symbolizes a duty to stand against injustice and defend the vulnerable. It is not a weapon, and Sikhs who wear it do so as a matter of religious obligation. [NEEDS GURSIMAR REVIEW]

Because it is a blade, kirpans raise practical questions about schools, workplaces, and airports. For example, the TSA does not allow kirpans in carry-on bags; they must go in checked baggage. Policies at schools vary. Our guide to flying with a kirpan or turban covers airport rules, and the USM advocacy program supports chapters dealing with these issues on campus.

## How to be respectful about the Five Ks

- **Do not touch** someone's kara, kirpan, or hair.
- **Do not assume** someone is or is not religious based on which Ks they wear.
- **Ask about meaning, not rules.** "What does your kara mean to you?" is better than "Are you allowed to take it off?"
- **Back up classmates** if a teacher, coach, or security guard questions an article of faith. Encourage them to contact campus administrators, and point them to USM's advocacy resources.

## For Sikh students

If you have had to explain your kirpan to a dorm RA or your kara to a lab TA, you are not alone. Sikh Student Associations are a good place to share notes on what has worked at your school, and USM's advocacy program exists so chapters have backing instead of facing it alone.

- **[Find your SSA](/ssas)** or **[start one](/start-an-ssa)** if your campus does not have one
- **[See USM events](/events)**
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"What are the Five Ks of Sikhism?","a":"The Five Ks are five articles of faith worn by initiated Sikhs: kesh (uncut hair), kangha (wooden comb), kara (steel bracelet), kachhera (undergarment), and kirpan (ceremonial sword). [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Do all Sikhs wear the Five Ks?","a":"No. The Five Ks are worn by initiated (Amritdhari) Sikhs. Many other Sikhs wear some of them, such as a kara or uncut hair. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is a kara?","a":"A kara is a steel bracelet worn by many Sikhs as an article of faith. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is a kirpan a weapon?","a":"Sikhs understand the kirpan as a religious article symbolizing a duty to stand against injustice and protect the vulnerable, not as a weapon. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can you bring a kirpan on a plane in the U.S.?","a":"According to the TSA, kirpans are not allowed in carry-on bags and must be packed in checked baggage, sheathed or securely wrapped.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101","TSA, Kirpans: https://www.tsa.gov/travel/security-screening/whatcanibring/items/kirpans"]$cms$::jsonb, $cms$["/guides/sikhi-101","/news/why-do-sikhs-wear-turbans","/news/what-is-the-khalsa","/news/flying-with-a-kirpan-or-turban-tsa-tips","/programs/advocacy"]$cms$::jsonb, $cms$["five ks of sikhism","what are the five ks","what is kara sikh","what is a kirpan","why do sikhs keep long hair"]$cms$::jsonb, $cms$Sikh Identity$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$visiting-a-gurdwara-for-the-first-time$cms$, $cms$Visiting a Gurdwara for the First Time: A Guide for Classmates$cms$, $cms$Visiting a Gurdwara for the First Time: A Guide$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Visiting a gurdwara for the first time? What to wear, covering your head, shoes, where to sit, langar, and simple etiquette tips for classmates.$cms$, $cms$Your friend from your dorm just invited you to the gurdwara this Sunday. You said yes immediately, because free food and a chance to see something new. Then the questions hit. What do I wear? Do I need to do anything? What if I mess up?

Relax. Gurdwaras welcome visitors all the time, and nobody expects you to know everything. Here is what to expect so you can walk in feeling comfortable.

## The short answer

Anyone can visit a gurdwara, whatever their faith. When you arrive, take off your shoes, wash your hands, and cover your head with a scarf or bandana. Sit on the floor in the main hall, and stay for langar, the free vegetarian meal shared with everyone. Avoid bringing tobacco or alcohol. [NEEDS GURSIMAR REVIEW]

## What is a gurdwara?

A gurdwara is the Sikh place of worship. BBC Bitesize explains the word as meaning "the doorway to God" or "gateway to the Guru," and notes that a gurdwara is any building where the Guru Granth Sahib, the Sikh scripture, is kept. [NEEDS GURSIMAR REVIEW]

Gurdwaras are also community centers. People come to pray, listen to kirtan, catch up with friends, volunteer, and eat together.

## Can anyone go to a gurdwara?

Yes. BBC Bitesize says people of all faiths are welcome inside a gurdwara. You do not need to be Sikh, and you do not need an invitation, though going with a friend makes it easier. [NEEDS GURSIMAR REVIEW]

## What to wear

- **Something modest and comfortable.** You will likely sit on the floor, so loose pants or a long skirt help.
- **A head covering.** Everyone covers their head, regardless of gender. A scarf or bandana works. Most gurdwaras keep scarves at the entrance for visitors. [NEEDS GURSIMAR REVIEW]
- **Socks you do not mind showing**, since shoes come off.

## When you arrive

1. **Take off your shoes** and leave them on the shoe racks.
2. **Wash your hands.** Many gurdwaras have sinks near the entrance.
3. **Cover your head** before entering the main hall.
4. **Leave tobacco and alcohol behind.** [NEEDS GURSIMAR REVIEW]

These steps come from BBC Bitesize and BBC Teach gurdwara guides.

## Inside the main hall (diwan hall)

- The **Guru Granth Sahib** sits on a raised platform under a canopy at the front. It is treated with great respect. [NEEDS GURSIMAR REVIEW]
- **Everyone sits on the floor**, showing respect and equality. In some gurdwaras, men and women sit on different sides. Follow what others do. [NEEDS GURSIMAR REVIEW]
- Try **not to point your feet toward the Guru Granth Sahib.** [NEEDS GURSIMAR REVIEW]
- **Kirtan** (singing of hymns) may be happening. Listen, and feel free to just sit quietly.
- Sikhs often **bow** before the Guru Granth Sahib when entering. Visitors are not expected to, and you can simply sit down respectfully. [NEEDS GURSIMAR REVIEW]
- You may be offered **Karah Parshad**, a sweet, buttery blessed food. Receive it with both hands cupped together. [NEEDS GURSIMAR REVIEW]

Services can be informal. People come and go quietly, so do not worry if you arrive mid-program.

## Langar: the best part (honestly)

After the service, everyone shares **langar**, a free vegetarian meal cooked and served by volunteers. People usually sit on the floor in rows to eat, a sign that everyone is equal. Take what you will eat, and say thank you. Read our full guide, "What Is Langar?" [NEEDS GURSIMAR REVIEW]

## Common questions from first-time visitors

- **Can I take photos?** Ask first. Many gurdwaras prefer no photos in the main hall.
- **Do I need to donate?** No. Donations are voluntary.
- **Can I wear a hat?** A scarf or bandana is better; ask a sevadar if unsure. [NEEDS GURSIMAR REVIEW]
- **What if I do something wrong?** Someone will kindly let you know. That is all.

## Why it is worth going

Visiting a gurdwara is one of the best ways to understand your Sikh classmates. It shows you what community, service, and equality look like in practice, not just on a slide.

Many Sikh Student Associations organize group gurdwara visits for classmates, especially around Gurpurabs and Vaisakhi.

## Go with your SSA

- **[See upcoming SSA and USM events](/events)**
- **[Find an SSA near you](/ssas)**
- **[Read Sikhi 101](/guides/sikhi-101)** before you go
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"Can non-Sikhs visit a gurdwara?","a":"Yes. People of all faiths are welcome inside a gurdwara. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What should I wear to a gurdwara?","a":"Modest, comfortable clothes you can sit on the floor in, plus a scarf or bandana to cover your head. Shoes come off at the entrance. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Do I have to cover my head at a gurdwara?","a":"Yes, everyone covers their head out of respect. Scarves are usually available at the entrance. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can I eat langar if I am not Sikh?","a":"Yes. Langar is a free vegetarian meal open to everyone. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What should I avoid at a gurdwara?","a":"Avoid bringing tobacco or alcohol, wearing shoes inside, or pointing your feet toward the Guru Granth Sahib. [NEEDS GURSIMAR REVIEW]","flagged":true}]$cms$::jsonb, $cms$["BBC Bitesize, A visit to a gurdwara: https://www.bbc.co.uk/bitesize/articles/zv7fsk7","BBC Teach, The Gurdwara: https://www.bbc.co.uk/teach/class-clips-video/articles/z4qc8xs","BBC Bitesize, What is Sikhism: https://www.bbc.co.uk/bitesize/articles/zkjpkmn","BBC Bitesize, The gurdwara (GCSE): https://www.bbc.co.uk/bitesize/guides/zc6hw6f/revision/1"]$cms$::jsonb, $cms$["/news/what-is-langar","/news/how-to-greet-a-sikh-friend","/news/sikh-holidays-and-gurpurabs","/news/what-sikh-students-wish-classmates-knew","/guides/sikhi-101"]$cms$::jsonb, $cms$["visiting a gurdwara","what to wear to a gurdwara","can anyone go to a gurdwara","sikh gurdwara etiquette","visiting a sikh temple for the first time"]$cms$::jsonb, $cms$Interfaith and Allyship$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$what-is-langar$cms$, $cms$What Is Langar? The Free Community Kitchen, Explained$cms$, $cms$What Is Langar? The Sikh Free Community Kitchen$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$What is langar? A friendly guide to the Sikh free community kitchen: who can eat, why it is free, how it connects to equality and seva, and how SSAs host it.$cms$, $cms$Picture a big hall. Hundreds of people sitting side by side on the floor: a grandmother, a group of college students, a family that just walked in off the street, someone who has not had a warm meal in days. Volunteers walk down the rows with buckets of dal and stacks of rotis. Nobody pays. Nobody is asked who they are.

That is langar. If you have ever been invited to "come eat at the gurdwara," this is what your friend meant.

## The short answer

Langar is the free community meal served at every gurdwara (Sikh place of worship). It is vegetarian, cooked and served by volunteers, and open to anyone of any background. People traditionally sit together on the floor to eat, as a sign that everyone is equal. [NEEDS GURSIMAR REVIEW]

## Is langar really free?

Yes. Langar is free to everyone. It is funded by voluntary donations and prepared by volunteers. You do not have to be Sikh, and you do not have to donate to eat. [NEEDS GURSIMAR REVIEW]

## Can anyone eat langar?

Yes. People of all faiths and backgrounds are welcome. BBC Bitesize describes langar as a free vegetarian meal served to anyone of any belief. If you are visiting a gurdwara, you will usually be invited to stay and eat. [NEEDS GURSIMAR REVIEW]

## Why is langar vegetarian?

Langar is served as a vegetarian meal so that anyone, regardless of dietary background, can eat it. [NEEDS GURSIMAR REVIEW]

## Why do people sit on the floor?

Sitting together on the floor, in rows, is a sign that everyone is equal. Rich or poor, any gender, any age, everyone sits at the same level and eats the same food. [NEEDS GURSIMAR REVIEW]

## What does langar have to do with Sikh beliefs?

USM's Sikhi 101 guide explains that Sikh teaching affirms the fundamental equality of all people, and that langar, the free community kitchen open to anyone regardless of background, is one expression of that teaching. [NEEDS GURSIMAR REVIEW]

Langar is also tied to **seva**, selfless service. Cooking, serving, and cleaning up are all seva, and volunteers do it without expecting anything back. [NEEDS GURSIMAR REVIEW]

## What is usually served?

Menus vary by gurdwara and by day, but you will often see dal (lentils), a sabzi (vegetable dish), rotis, rice, and sometimes kheer (rice pudding). Water or chai is common. [VERIFY with local sevadars]

## What to expect if you go for the first time

- **Cover your head.** Most gurdwaras have scarves at the entrance you can borrow.
- **Take off your shoes** and wash your hands.
- **Sit where people show you**, usually on mats on the floor. Chairs are often available if you need one.
- **Hold out your hands or plate** when servers come by. You can say "bas" or just raise a hand when you have enough. [VERIFY]
- **Take only what you will eat.** Food is not wasted.
- **Say thank you.** A simple smile works.

These practices come from BBC Bitesize's gurdwara guides. Our guide to visiting a gurdwara for the first time goes deeper. [NEEDS GURSIMAR REVIEW]

## Langar on campus

Many Sikh Student Associations host langar-style meals on campus, open to everyone. They are some of the most-loved events SSAs run, and a great way for classmates to experience langar without having to find a gurdwara first. [NEEDS GURSIMAR REVIEW]

If your SSA wants to host one, plan for:

- **Food safety rules** on your campus (many schools require approved vendors or a permit)
- **A venue** with space for people to sit
- **Volunteers** for cooking, serving, and cleanup
- **Partnership with a local gurdwara**, which can help with recipes, quantities, and guidance [NEEDS GURSIMAR REVIEW]

Our post "Langar Wali Dal for a Campus Crowd" covers the kitchen side.

## Why langar matters to Sikh students

For a lot of Sikh students, langar is one of the first things they miss when they leave home for college. It is not only the food. It is the feeling of sitting shoulder to shoulder with people from every walk of life, being served by volunteers, and then taking a turn serving others. Bringing that experience to campus, even once a semester, is one of the most meaningful things an SSA can do, both for Sikh students and for classmates who have never experienced it.

## Get involved

- **[See upcoming SSA and USM events](/events)**, including community meals near you
- **[Find your SSA](/ssas)**
- **[Start an SSA](/start-an-ssa)** if your campus does not have one, and get USM's first-event playbook
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"What is langar?","a":"Langar is the free vegetarian community meal served at gurdwaras, cooked and served by volunteers and open to anyone. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is langar free?","a":"Yes. Langar is free for everyone and is supported by voluntary donations and volunteer service. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can non-Sikhs eat langar?","a":"Yes. People of all faiths and backgrounds are welcome to eat langar. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Why do people sit on the floor for langar?","a":"Sitting together on the floor shows that everyone is equal, regardless of wealth, gender, or age. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is langar seva?","a":"Langar seva is volunteering to cook, serve, or clean up langar, done as selfless service. [NEEDS GURSIMAR REVIEW]","flagged":true}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101","BBC Bitesize, A visit to a gurdwara: https://www.bbc.co.uk/bitesize/articles/zv7fsk7","BBC Bitesize, How Sikhs show care: https://www.bbc.co.uk/bitesize/articles/zk6b3j6","BBC Teach, The Gurdwara: https://www.bbc.co.uk/teach/class-clips-video/articles/z4qc8xs"]$cms$::jsonb, $cms$["/guides/sikhi-101","/news/seva-ideas-for-college-students","/news/langar-wali-dal-for-a-campus-crowd","/news/visiting-a-gurdwara-for-the-first-time","/start-an-ssa"]$cms$::jsonb, $cms$["what is langar","langar meaning","is langar free","can anyone eat langar","langar seva"]$cms$::jsonb, $cms$Seva and Service$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$what-is-vaisakhi$cms$, $cms$What Is Vaisakhi? Meaning and How SSAs Celebrate$cms$, $cms$What Is Vaisakhi? Meaning and How SSAs Celebrate$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$What is Vaisakhi? The meaning of the Sikh festival, the 1699 founding of the Khalsa, nagar kirtan, and how Sikh students celebrate on campus.$cms$, $cms$Every April, something special happens in cities with big Sikh communities. Streets fill with saffron and blue. Floats roll by with kirtan playing. Volunteers hand out free food to anyone walking past. Kids, grandparents, and college students all show up.

That is Vaisakhi. If you have seen a nagar kirtan parade and wondered what it was all about, here is the guide.

## The short answer

Vaisakhi (also spelled Baisakhi) is one of the most important dates in the Sikh calendar, celebrated on April 13 or 14. It began as a harvest festival in Punjab, and for Sikhs it commemorates 1699, when Guru Gobind Singh, the tenth Guru, founded the Khalsa at Anandpur Sahib. [NEEDS GURSIMAR REVIEW]

## Vaisakhi before 1699: a harvest festival

According to the BBC, Vaisakhi was a long-established harvest festival in Punjab, celebrated well before it took on its added meaning for Sikhs. That is why you may hear Punjabis of different backgrounds talk about Vaisakhi as a harvest celebration too. [NEEDS GURSIMAR REVIEW]

## Why Vaisakhi is important to Sikhs

In 1699, Guru Gobind Singh chose Vaisakhi as the occasion to found the Khalsa in front of thousands at Anandpur Sahib. As the BBC tells it, the Guru asked who was willing to give their life, and five men stepped forward one by one. They became known as the Panj Piare, the "Beloved Five," and were the first initiated into the Khalsa with Amrit. This is the basis of the Sikh initiation ceremony. [NEEDS GURSIMAR REVIEW]

The Khalsa is the community of initiated Sikhs. USM's Sikhi 101 guide explains that Sikhs who take Amrit commit to a code of conduct that includes wearing the Five Ks and keeping daily prayer. [NEEDS GURSIMAR REVIEW] Our post on the Khalsa goes deeper.

## Is Vaisakhi the Sikh New Year?

The BBC describes Vaisakhi as the Sikh New Year festival. You may see different calendars and views discussed in Sikh communities, so it is worth asking your local gurdwara how they mark it. [NEEDS GURSIMAR REVIEW]

## How Sikhs celebrate Vaisakhi

- **Gurdwara programs.** Gurdwaras are decorated and visited, with kirtan and prayers. [NEEDS GURSIMAR REVIEW]
- **Nagar kirtan.** Processions through the streets ("nagar" means town) with kirtan, led by five Sikhs representing the Panj Piare, with Guru Granth Sahib Ji carried in a place of honor. [NEEDS GURSIMAR REVIEW]
- **Langar and free food** for everyone along the route.
- **Amrit ceremonies.** Many Sikhs choose to be initiated into the Khalsa on Vaisakhi. [NEEDS GURSIMAR REVIEW]
- **Music and dance**, including bhangra and giddha at cultural events.

## Vaisakhi on campus

Vaisakhi falls during spring semester, which makes it a big moment for Sikh Student Associations. Ideas SSAs use:

- **Vaisakhi kirtan or divaan** on campus or at a local gurdwara [NEEDS GURSIMAR REVIEW]
- **Group trip to a nagar kirtan** in a nearby city
- **"What is Vaisakhi?" info table** with chai and a short handout for classmates
- **Turban-tying booth** in saffron and blue
- **Cultural night** with bhangra or giddha teams
- **Seva project** like a food drive, connecting the celebration to service

Plan early. Many campus event bookings and funding requests close weeks before the event.

## A simple Vaisakhi checklist for SSA boards

If you are on an SSA board, here is a planning timeline students have found useful:

1. **Eight weeks out:** pick the event type, book a room, and submit any student government funding request. Deadlines often come earlier than you expect.
2. **Six weeks out:** reach out to a local gurdwara if you want help with kirtan, langar, or speakers. [NEEDS GURSIMAR REVIEW]
3. **Four weeks out:** design a flyer, post it on Instagram, and share it with partner clubs like the MSA, HSA, or South Asian Student Association.
4. **Two weeks out:** confirm volunteers for setup, food, photos, and cleanup.
5. **Event day:** have a welcome table with a short explainer for first-time guests, and collect emails.
6. **After:** post photos (with permission), thank volunteers, and send a follow-up to everyone who signed in.

If your SSA is new, USM's starter kit includes a first-event playbook and a funding guide, and a USM coordinator reaches out within a week of your application.

## Tips for non-Sikh friends

- "Happy Vaisakhi" is a kind greeting.
- At a nagar kirtan, you are usually welcome to watch and eat. Cover your head near the procession out of respect. [NEEDS GURSIMAR REVIEW]
- Ask your Sikh friends what Vaisakhi means to them personally.

## Celebrate with USM

- **[See upcoming events](/events)** and spring programs across the network
- **[Find your SSA](/ssas)**
- **[Start an SSA](/start-an-ssa)** to host Vaisakhi on your campus next spring, with USM's first-event playbook and funding guide
- **Join the USM newsletter** in the site footer
$cms$, null, null, null, $cms$[{"q":"What is Vaisakhi?","a":"Vaisakhi is a Sikh festival on April 13 or 14 that commemorates the founding of the Khalsa by Guru Gobind Singh in 1699. It also has roots as a Punjabi harvest festival. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Why is Vaisakhi important?","a":"For Sikhs, Vaisakhi marks the creation of the Khalsa and the first Amrit ceremony with the Panj Piare in 1699. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"How do Sikhs celebrate Vaisakhi?","a":"With gurdwara programs, kirtan, nagar kirtan processions, langar, and for some, taking Amrit. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is a nagar kirtan?","a":"A procession through the streets with hymn singing, led by five Sikhs representing the Panj Piare. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is Vaisakhi the same as Baisakhi?","a":"Yes, Baisakhi is another common spelling.","flagged":false}]$cms$::jsonb, $cms$["BBC Religions, Vaisakhi: https://www.bbc.co.uk/religion/religions/sikhism/holydays/vaisakhi.shtml","United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101"]$cms$::jsonb, $cms$["/news/what-is-the-khalsa","/news/sikh-holidays-and-gurpurabs","/news/bandi-chhor-divas-guide","/news/the-five-ks-of-sikhism-explained","/events"]$cms$::jsonb, $cms$["what is vaisakhi","vaisakhi meaning","why is vaisakhi important","vaisakhi celebration","how did vaisakhi start"]$cms$::jsonb, $cms$Sikh Festivals$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$what-sikh-students-wish-classmates-knew$cms$, $cms$What Sikh Students Wish Their Classmates Knew$cms$, $cms$What Sikh Students Wish Their Classmates Knew$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Sikh students on what actually helps: questions that are welcome, assumptions to drop, and simple ways to be a good friend and classmate on campus.$cms$, $cms$Most of the time, being a Sikh student on campus is just being a student. Midterms, roommate drama, the dining hall running out of the good cereal. But there are moments that are different, and they usually come down to what classmates know, or do not know, about who we are.

This is not a list of complaints. It is closer to a friendly heads-up from the Sikh students in your lecture hall, lab group, and intramural team. Every Sikh person is different, so treat this as a starting point, not a rulebook.

## The short answer

Sikh students mostly want what every student wants: to be seen as individuals. It helps when classmates ask curious, respectful questions, learn to say names correctly, avoid assumptions based on a turban or beard, and speak up if someone is being harassed. Getting to know Sikh friends is better than relying on stereotypes or the internet.

## 1. Questions are usually welcome. Tone matters.

"What does your turban mean to you?" is a great question. "Why do you wear that thing?" lands differently, even if the curiosity behind it is the same.

Asking about someone's experience, rather than demanding an explanation, makes the conversation feel like a conversation. And if your friend does not want to get into it right before a chem exam, that is fine too.

## 2. Not every Sikh looks the same

Some Sikhs wear a turban (dastaar) and keep uncut hair. Some do not. Some wear a kara, a steel bracelet, every day. Sikh women may also wear a dastaar. How someone practices is personal, and you cannot tell how "religious" someone is by looking at them. [NEEDS GURSIMAR REVIEW]

## 3. We are not who the stereotypes say we are

Sikh Americans have long dealt with being mistaken for other groups or targeted because of how they look. You do not need to be an expert on any of this. Just do not assume someone's background, beliefs, or politics from their appearance, and do not repeat jokes that treat a turban as a punchline.

## 4. Please learn our names

Names like Gurpreet, Harjot, Simran, or Jasleen are not hard. They are just unfamiliar to some people. Ask once, practice, and use the name. Shortening it into a nickname nobody asked for is not a favor. Many Sikhs also use Singh or Kaur, which carry meaning in Sikhi, so they are worth getting right too. [NEEDS GURSIMAR REVIEW]

## 5. Do not touch the turban or hair

This one is simple. Do not touch someone's turban, patka, or hair, or ask to try it on as a joke. If you are curious what it is like to wear one, many Sikh Student Associations host turban-tying events where you can learn respectfully, with people who are excited to share.

## 6. Sikhi is a whole way of life, not just a look

A lot of what Sikh students care about is not visible at all: ideas like seva (selfless service), equality, and standing up for others. [NEEDS GURSIMAR REVIEW] That is why you will often find Sikh students organizing food drives, volunteering, or cooking for crowds at a campus event. If you see a langar-style meal on campus, you are usually welcome to sit down and eat. [NEEDS GURSIMAR REVIEW]

## 7. Speaking up matters more than you think

If someone makes a comment about a Sikh classmate's turban, or worse, the most helpful thing is often simple: "Hey, not cool," or checking in afterward with "That was messed up. You okay?" You do not need a speech. You just need to not stay silent.

If something serious happens, encourage your friend to report it to campus bias response or the dean of students, and offer to go with them.

## 8. Campus spaces can be more welcoming with small changes

Small things make a difference. A quiet room for reflection or prayer. Event food that has a vegetarian option. Professors who know a major Sikh observance might fall during exam week. Students at UCSB worked through their SSA and the Muslim Student Association to open an interfaith reflection room on campus. That kind of change starts with someone asking.

## 9. We want to share, on our terms

Sikh students often love talking about their festivals, music, food, and history. Come to an SSA event. Ask your friend if you can join them at the gurdwara sometime. Try the chai. The best way to understand is to show up.

## How to be a great friend to Sikh classmates

- Ask open, respectful questions
- Learn and use names correctly
- Do not assume, and do not touch hair or turbans
- Speak up if someone is being harassed
- Go to an SSA event and bring a friend

## For Sikh students reading this

If you are the only Sikh student in your classes or dorm, you are not the only one out there. United Sikh Movement connects Sikh students across 40+ SSAs nationwide through retreats, conferences, mentors, and events, so you can find your sangat wherever you are.

**[Find an SSA near you or join the USM email list](/join) [VERIFY URL]** to hear about events like our upcoming Bandi Chhor Divas Celebration and Alumni Career Night.
$cms$, null, null, null, $cms$[{"q":"Is it okay to ask a Sikh classmate about their turban?","a":"Usually, yes, if you ask respectfully and out of genuine curiosity. Questions like \"What does it mean to you?\" tend to go well. Respect it if they would rather not talk about it at that moment.","flagged":false},{"q":"Do all Sikhs wear turbans?","a":"No. Some Sikhs wear a turban and keep uncut hair, and some do not. How someone practices is personal. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is the best way to support Sikh students on campus?","a":"Learn names, avoid stereotypes, speak up against harassment, and attend events hosted by your Sikh Student Association.","flagged":false},{"q":"Can non-Sikhs attend Sikh Student Association events?","a":"Most SSAs welcome everyone. Events like turban-tying days and community meals are often designed for classmates who want to learn.","flagged":false},{"q":"What is United Sikh Movement?","a":"United Sikh Movement is a national network that supports 40+ Sikh Student Associations with leadership training, mentorship, events, and resources.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101","United Sikh Movement homepage (UCSB reflection room, events): https://unitedsikhmovement.org"]$cms$::jsonb, $cms$["/news/how-to-start-a-sikh-student-association","/news/seva-ideas-for-college-students","/events","/impact"]$cms$::jsonb, $cms$["sikh students in college","what to know about sikh classmates","sikh identity on campus","sikh turban questions","how to support sikh students"]$cms$::jsonb, $cms$Sikh identity on campus (spoke)$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$why-do-sikhs-wear-turbans$cms$, $cms$Why Do Sikhs Wear Turbans? A Plain Guide for Classmates$cms$, $cms$Why Do Sikhs Wear Turbans? A Guide for Classmates$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-11-02$cms$::timestamptz, $cms$Why do Sikhs wear turbans? A plain, friendly guide to the dastaar for classmates and friends, plus how to ask good questions and find Sikh students on campus.$cms$, $cms$Maybe you sit next to someone in Orgo who ties a crisp navy turban every morning. Maybe your new roommate wears a patka to the gym. Maybe you have wondered about it for years and never felt sure how to ask.

Good news: you are allowed to be curious. This guide covers what the turban is, why Sikhs wear it, and how to talk about it without making things awkward. It is written by Sikh students, for anyone who wants to understand.

## The short answer

Sikhs wear a turban, called a dastaar, as an article of faith. It covers uncut hair (kesh) and is a visible commitment to Sikh identity and values. Both Sikh men and Sikh women may wear one. It is not a fashion accessory or a cultural costume, and removing it in public is understood as a serious violation of a Sikh's religious practice. [NEEDS GURSIMAR REVIEW]

## What is a dastaar?

"Dastaar" is the Punjabi word Sikhs commonly use for the turban. It is a long piece of cloth tied carefully around the head, usually over a smaller under-wrap. Styles, colors, and lengths vary a lot from person to person.

You may also see a **patka**, a smaller head covering that many Sikh kids and athletes wear, or a **keski**, a smaller turban some Sikhs wear on its own or under a dastaar. [NEEDS GURSIMAR REVIEW]

If your friend has a specific name for theirs, use their word. People's practice and vocabulary differ.

## Why Sikhs wear it

USM's Sikhi 101 guide puts it this way: the turban is an article of faith that covers uncut hair and is worn as a visible commitment to Sikh identity and values. [NEEDS GURSIMAR REVIEW]

A few meanings come up again and again when Sikhs talk about it:

- **Dignity and responsibility.** For many Sikhs, the turban carries meanings of dignity and responsibility. [NEEDS GURSIMAR REVIEW]
- **Equality.** Historically, turbans were worn by rulers and nobility. Sikh Gurus encouraged all Sikhs to wear one regardless of social standing, which made a statement about equal worth. [NEEDS GURSIMAR REVIEW]
- **Identity you can see.** A Sikh in a dastaar is recognizable in a crowd. Many Sikhs describe that visibility as a commitment to live by Sikh values in public, not just in private. [NEEDS GURSIMAR REVIEW]

The turban is closely tied to **kesh**, uncut hair, which is one of the Five Ks worn by initiated Sikhs. If you want the bigger picture, read our guide to the Five Ks. [NEEDS GURSIMAR REVIEW]

## Do all Sikhs wear turbans?

No. Sikhs practice across a spectrum. Some keep uncut hair and wear a dastaar every day. Some wear one on certain occasions. Some do not wear one at all. You cannot tell how seriously someone takes their faith from their head. [NEEDS GURSIMAR REVIEW]

## Do Sikh women wear turbans?

Yes, some do. Both Sikh men and Sikh women may wear a turban. Many Sikh women also cover their heads with a chunni (scarf), especially at the gurdwara. [NEEDS GURSIMAR REVIEW]

## Is a turban the same as what other religions wear?

Plenty of people around the world wear head coverings for many reasons. The Sikh dastaar has its own meaning within Sikhi. In North America, Sikhs are often misidentified as members of other groups because of the turban and beard, and that confusion has had real consequences, including hate crimes. Violence against anyone because of faith or appearance is wrong, full stop. Our post on Sikh, Muslim, or Hindu explains more.

## How to ask about someone's turban (without making it weird)

A few things that help:

- **Ask about them, not "that thing."** "What does your turban mean to you?" works. "Why do you wear that?" can feel like a demand.
- **Pick a good moment.** Five minutes before a midterm is not it.
- **Do not touch it.** Ever. Do not ask to try it on as a joke.
- **Accept "not right now."** Nobody owes a lecture on demand.
- **Come to a turban-tying event.** Many Sikh Student Associations host them, and they are a fun, respectful way to learn how a dastaar is tied, with people who are excited to share.

## Turbans on campus: what helps

Small things go a long way:

- In labs, ask your classmate or professor how safety gear can work with a turban instead of assuming it cannot.
- On sports teams, coaches and teammates who ask first make it easier for Sikh athletes to play.
- If someone mocks a turban, a simple "not cool" matters more than you think.

If you are a Sikh student who has dealt with a turban issue at school or work, USM's guide to wearing a turban to a job interview and our advocacy program can help.

## Find Sikh students near you

Curious friends and Sikh students alike are welcome at most SSA events. United Sikh Movement supports a network of 40 active chapters across the country.

- **[Find your SSA](/ssas)**
- **[See upcoming events](/events)**
- **[Read Sikhi 101](/guides/sikhi-101)** for the basics on turbans, the Five Ks, and the Khalsa
- **Join the USM newsletter** (signup in the site footer) for events and stories from Sikh students
$cms$, null, null, null, $cms$[{"q":"Why do Sikhs wear turbans?","a":"Sikhs wear a turban, or dastaar, as an article of faith. It covers uncut hair and is a visible commitment to Sikh identity and values, including dignity, responsibility, and equality. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"What is a dastaar?","a":"Dastaar is the Punjabi word commonly used for the Sikh turban, a long cloth tied around the head over uncut hair. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Do all Sikhs wear turbans?","a":"No. Sikhs practice across a spectrum. Some wear a dastaar every day, some on occasions, and some not at all. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Can Sikh women wear turbans?","a":"Yes. Both Sikh men and Sikh women may wear a turban. [NEEDS GURSIMAR REVIEW]","flagged":true},{"q":"Is it rude to ask a Sikh about their turban?","a":"Usually not, if you ask respectfully and at a good moment. Ask what it means to them, and never touch someone's turban.","flagged":false}]$cms$::jsonb, $cms$["United Sikh Movement, Sikhi 101: https://unitedsikhmovement.org/guides/sikhi-101"]$cms$::jsonb, $cms$["/guides/sikhi-101","/news/the-five-ks-of-sikhism-explained","/news/sikh-muslim-or-hindu","/news/what-sikh-students-wish-classmates-knew","/news/turban-job-interview","/news/flying-with-a-kirpan-or-turban-tsa-tips"]$cms$::jsonb, $cms$["why do sikhs wear turbans","sikh turban meaning","what is a dastaar","sikh dastaar meaning","why sikh turban"]$cms$::jsonb, $cms$Sikh Identity$cms$, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-student-fafsa-merit-aid$cms$, $cms$First-Gen Sikh Student Guide to FAFSA, Merit Aid, and Need-Based Grants$cms$, $cms$First-Gen Sikh Student FAFSA, Merit Aid and Grant Guide | USM$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Navigating financial aid as a first-generation Sikh college student can feel overwhelming. Here is a clear step-by-step playbook for FAFSA, CSS Profile, merit aid, and community grants.$cms$, $cms$Paying for college is one of the biggest sources of stress for first-generation Sikh students and their families. Many Sikh parents work long hours in small businesses, trucking, healthcare, or trades and want to support their children, yet nobody ever hands families a plain-English manual on how American college financial aid actually works.

The good news is that sticker price is rarely what you have to pay. Between federal need-based aid, state grants, institutional merit scholarships, and community awards, students who understand the timeline and paperwork can dramatically reduce out-of-pocket costs without taking on unnecessary debt. This guide walks through every layer of college funding so you can build a smart plan from day one.

## Start with the FAFSA every single year

The Free Application for Federal Student Aid (FAFSA) is the foundation of almost all need-based aid in the United States. Even if your family thinks their income is too high to qualify, file it anyway. Many universities require a completed FAFSA on file before they will award their own institutional grants, work-study jobs, or even certain merit scholarships.

Keep these practical steps in mind before you sit down with your parents:

- **Create FSA IDs early.** Both the student and any contributing parent need their own StudentAid.gov account before filling out the form. Set these up ahead of time so identity verification does not delay your submission.
- **Gather tax and business records.** If your family owns a small business, restaurant, convenience store, or independent trucking operation, keep recent federal tax returns and business asset records handy. Always verify current FAFSA asset reporting rules directly on StudentAid.gov, as federal definitions can change from year to year.
- **Watch state and school priority deadlines.** Federal deadlines stay open for months, but state grant programs and campus financial aid pools often run out of money early. Check each university's priority financial aid date and submit as soon as the form opens.

## Know when the CSS Profile is required

Public universities usually rely only on the FAFSA, while many selective private colleges also require the CSS Profile through the College Board. The CSS Profile asks deeper questions about household finances, home equity, and family businesses so private institutions can allocate their own grant budgets.

If your family has complex finances, such as supporting extended relatives, paying high medical bills, or experiencing a recent drop in business income, use the special circumstances section on the CSS Profile and follow up directly with the school's financial aid office. Fee waivers are available for eligible families, so check the College Board website before paying to submit.

## Stack institutional merit aid and state grants

Need-based aid is only half the equation. Merit aid is awarded for grades, test scores, leadership, community service, or specialized talents, regardless of family income.

- **Apply by Early Action or scholarship priority deadlines.** Many public flagship universities automatically consider students for merit awards only if their application arrives by an early fall deadline.
- **Look at in-state public honors colleges.** Honors programs at state universities frequently pair lower in-state tuition with dedicated merit stipends, research grants, and housing scholarships.
- **Search your state higher education agency.** State grants for residents often have separate applications or GPA verification steps beyond the FAFSA. Confirm exact eligibility rules on your state agency's official website.

{{signup}}

## Combine community scholarships and emergency grants

Once federal, state, and university aid are accounted for, external scholarships can help close the remaining gap for books, housing, or tuition. Start with local organizations, regional Sikh foundations, gurdwaras that offer youth education awards, and national Sikh student scholarships. You can explore USM's curated starting list in our [Sikh scholarships guide](/news/sikh-scholarships), and always confirm current deadlines and award amounts on each sponsor's official page.

If you are already enrolled in college and hit an unexpected financial shock, such as a family medical emergency, a broken laptop, or a sudden rent shortfall, ask your Dean of Students office about campus emergency grants. Most universities maintain small, fast-turnaround funds that do not need to be repaid, yet first-gen students rarely hear about them unless they ask.

## How to read and appeal your financial aid offer

When admission letters arrive in the spring, compare every financial aid package line by line. Separate true gift aid (grants and scholarships you never repay) from loans and work-study. Calculate your net cost at each school by subtracting only grants and scholarships from the total cost of attendance.

If your top-choice school gave you less aid than you need, or less than a comparable university offered, you can submit a polite financial aid appeal (often called a professional judgment review).

1. **Document concrete changes.** Gather proof if your family's income dropped since the tax year on your FAFSA, if medical expenses rose, or if another sibling entered college.
2. **Share competing offers respectfully.** If a peer institution offered stronger grant support, send a clear, grateful letter to the financial aid office explaining why their school is your first choice and asking whether they can review your package.
3. **Ask about outside scholarship displacement.** Before accepting external awards, ask the financial aid office whether outside scholarships reduce your loans and work-study first rather than cutting your university grant.

## Build your support system on campus

Navigating financial aid does not have to be a solo project. Connect with your campus first-generation student center, talk to older students in your [local Sikh Student Association](/ssas), and ask how upperclassmen secured research stipends, resident assistant roles, or departmental scholarships. United Sikh Movement connects a nationwide network of Sikh Student Associations so first-gen students can trade real playbooks instead of guessing alone. If you have questions or want to get connected with student leaders, [reach out to the USM team](/contact).$cms$, null, $cms$/photos/pillar-professional.jpg$cms$, $cms${"heading":"Get financial aid and scholarship alerts","body":"Join the USM list for curated scholarship deadlines, first-gen college guides, and student funding resources."}$cms$::jsonb, null, null, null, $cms$["first gen sikh student fafsa guide","college financial aid for sikh students","merit aid tips first generation college","need based college grants sikh students","how to appeal college financial aid","sikh college scholarship and grant guide"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$grad-school-funding-sikh-students$cms$, $cms$Funding Grad School as a Sikh Student: Law, Med, MBA, and STEM Fellowships$cms$, $cms$Funding Grad School for Sikh Students: Fellowships and Aid | USM$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Graduate school does not have to mean crushing debt. Learn how Sikh students fund law, medical, MBA, and STEM degrees through fellowships, assistantships, and targeted aid.$cms$, $cms$Deciding to pursue a graduate degree is exciting, but the cost of law school, medical school, business school, or a master's program can make any student pause. Many Sikh students feel pressure to either self-fund through family savings or take on massive graduate loans without realizing how different graduate financial aid is from undergraduate aid.

Unlike undergrad, where need-based federal grants do much of the heavy lifting, graduate funding is driven heavily by fellowships, institutional merit scholarships, assistantships, and employer sponsorship. The exact strategy depends on your degree track. This guide breaks down how to fund law, medical, MBA, and STEM graduate programs with clarity and discipline.

## Law school: test scores, merit scholarships, and negotiation

In law school admissions, institutional merit scholarships are tied closely to your LSAT score and undergraduate GPA. Raising your LSAT score by even a few points can shift your admission package from full tuition to substantial merit support.

- **Invest in high-quality prep without overspending.** Before paying thousands for commercial courses, look at community-led resources. United Sikh Movement and the Sikh Legal Society offer [free LSAT mentoring and prep](/news/free-lsat-mentoring) led by Sikhs who scored in the 97th percentile and above.
- **Apply broadly across peer schools.** Law schools regularly reconsider scholarship offers when an admitted student shares a stronger offer from a peer institution in the same region or tier.
- **Watch conditional scholarship clauses.** Always read the fine print before accepting a law school award. Check whether the scholarship requires maintaining a specific class rank or GPA curve, and ask the admissions office what percentage of students retain their award after the first year.
- **Explore public interest fellowships and LRAPs.** If you plan to work in public defense, civil rights, government, or nonprofit law, check each school's Loan Repayment Assistance Program (LRAP) and public interest fellowships.

## Medical and dental school: service scholarships and fee assistance

Medical and dental schools award fewer pure merit scholarships than law schools, so planning ahead matters even more.

- **Start with application fee waivers.** Both the AAMC Fee Assistance Program (for medical school) and ADEA fee assistance resources (for dental school) help eligible students reduce exam registration and primary application fees. Verify current income thresholds and benefits directly on the AAMC and ADEA websites.
- **Research service-commitment programs.** Programs such as the National Health Service Corps (NHSC) Scholarship and military Health Professions Scholarship Programs cover tuition and stipends in exchange for practicing in underserved areas or serving after training. Make sure you understand the exact service terms before applying.
- **Check state public medical schools and institutional need aid.** Attending an in-state public medical school often saves more than any external scholarship. Also check whether your target schools offer institutional need-based grants or dual-degree MD/PhD funding, which typically includes tuition coverage and a research stipend.

{{signup}}

## MBA programs: fellowships, consortiums, and employer tuition

Business schools care deeply about leadership trajectory, community impact, and career clarity.

- **Target named fellowships early.** Most top MBA programs automatically consider applicants for merit fellowships if you apply in Round 1 or Round 2. Highlight your community building, SSA leadership, or nonprofit seva clearly in your essays and resume.
- **Look into mission-aligned fellowship networks.** Organizations such as the Forté Foundation (for women in business), Management Leadership for Tomorrow, and school-specific first-gen fellowships provide both funding and strong recruiting pipelines. Always check current eligibility on each organization's website.
- **Ask your employer about sponsorship.** Many consulting firms, banks, and large tech companies offer partial or full MBA tuition reimbursement in exchange for returning to the company for a set period after graduation.

## STEM master's and PhD programs: fellowships and assistantships

If you are pursuing a research-based STEM graduate degree, aim never to pay full sticker price for a PhD, and look closely at funded options for master's degrees.

- **External national fellowships.** Programs like the NSF Graduate Research Fellowship Program (GRFP), GEM Fellowship, and Department of Energy or Department of Defense fellowships fund graduate research and carry strong prestige. Confirm current citizenship, field, and deadline rules on each agency's official website.
- **Graduate Research Assistantships (GRA) and Teaching Assistantships (GTA).** Email faculty members whose labs match your interests before applying. Securing a GRA or GTA often includes a tuition waiver plus a monthly living stipend.
- **Paul and Daisy Soros Fellowships for New Americans.** If you are an immigrant or the child of immigrants pursuing full-time graduate study in any field in the United States, review the Paul and Daisy Soros Fellowship eligibility criteria and timeline well before the fall deadline.

## Protect your finances before you enroll

Before signing any graduate enrollment deposit, build a simple spreadsheet comparing total cost of attendance, guaranteed multi-year gift aid, and realistic starting salaries in your target field. Talk directly with Sikh professionals who have already walked that degree path. Through USM's nationwide network of Sikh Student Associations and alumni mentors, you can ask honest questions about debt, fellowships, and career return on investment before committing. Explore our [Sikh scholarships resource](/news/sikh-scholarships) or [contact USM](/contact) to connect with mentors in your field.$cms$, null, $cms$/photos/prog-lsat-prep.jpg$cms$, $cms${"heading":"Get grad school and fellowship updates","body":"Join the USM list for free test-prep cohorts, graduate mentorship, and fellowship guides for Sikh students."}$cms$::jsonb, null, null, null, $cms$["funding grad school sikh students","law school scholarships first gen students","stem graduate fellowships guide","how to pay for medical school scholarships","mba fellowships for diverse applicants","graduate assistantship funding tips"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$free-mcat-dat-prep-sikh-premed$cms$, $cms$Free MCAT and DAT Prep and Pre-Med Mentoring Guide for Sikh Students$cms$, $cms$Free MCAT and DAT Prep and Pre-Med Mentoring Guide | USM$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$You do not need a multi-thousand-dollar prep course to crush the MCAT or DAT. Here is a practical roadmap of free study resources, study schedules, and Sikh pre-health mentoring.$cms$, $cms$Healthcare is one of the most popular career paths among Sikh college students, yet the road to medical or dental school can feel built to filter out anyone without deep pockets or insider connections. Commercial MCAT and DAT prep courses routinely cost thousands of dollars, and many first-generation students burn out trying to juggle organic chemistry, clinical hours, family expectations, and exam prep at the same time.

Here is the honest truth from students who scored well and earned acceptances: expensive live prep courses are optional, not mandatory. What actually moves your score is active practice, disciplined review of your mistakes, and honest guidance from mentors who have already taken the exam. This guide lays out a free and low-cost MCAT and DAT study framework plus practical ways to build your Sikh pre-health support network.

## Start with official fee assistance before buying anything

Before you spend a dollar on practice exams or question banks, check whether you qualify for official fee assistance.

- **For pre-med students (AAMC Fee Assistance Program):** Eligible applicants receive reduced MCAT registration fees, complimentary access to official AAMC MCAT prep materials, and waived primary AMCAS application fees for a set number of schools. Always verify current household income criteria and benefits directly on the AAMC website before registering.
- **For pre-dental students (ADEA and ADA resources):** Check the ADA website for DAT partial fee waiver windows, which open on specific dates and are awarded in limited quantities, and review ADEA AADSAS fee assistance guidelines well before your application cycle.

## Build a high-yield free MCAT study stack

You can cover the entire MCAT content blueprint without buying a commercial course by combining trusted free resources with official practice tests.

- **Content foundation:** The Khan Academy MCAT collection (developed in collaboration with the AAMC) covers biology, biochemistry, chemistry, physics, psychology, and sociology for free. Pair it with open-source community study notes for psychology and sociology terms.
- **Active recall:** Download Anki, a free spaced-repetition flashcard tool on desktop, and use well-vetted community MCAT decks to lock in amino acids, metabolic pathways, and behavioral science concepts every single day.
- **Daily reading practice:** For CARS (Critical Analysis and Reasoning Skills), build a daily habit of reading dense humanities and social science passages and practicing timed passage analysis using free daily question portals before transitioning to official AAMC CARS packs.
- **Official practice exams:** Save your limited budget for official AAMC full-length practice exams and section banks in the final weeks of prep, because nothing matches the exact logic and wording of the real test.

{{signup}}

## Build a focused DAT study stack

The Dental Admission Test rewards precision, visual speed, and consistent biology and chemistry review.

- **Sciences and Quantitative Reasoning:** Start with free university lecture series, open organic chemistry reaction sheets, and structured biology outlines to build your baseline before paying for any timed test simulator.
- **Perceptual Ability Test (PAT):** You cannot cram spatial reasoning in the final week. Spend fifteen to twenty minutes every day practicing keyholes, angle ranking, hole punching, and pattern folding using free daily generators so visual accuracy becomes automatic.
- **Targeted practice tests:** Once content review is solid, focus your budget on timed practice tests that mirror the real exam interface so your pacing on Reading Comprehension and Quantitative Reasoning stays calm under pressure.

## Structure a realistic study timeline

Most students overestimate what they can absorb in a single marathon weekend and underestimate what steady daily work produces over three to four months.

1. **Phase 1: Content and flashcards (first third of your timeline).** Review one to two chapters or video modules per day, make or unlock matching Anki cards, and do light untimed practice questions right away.
2. **Phase 2: Question banks and error logs (middle third).** Shift heavily toward timed practice blocks. Keep a simple spreadsheet tracking every missed question: why you missed it (content gap, misread the stem, or ran out of time) and what rule prevents repeating that mistake.
3. **Phase 3: Full-length exams under test-day conditions (final third).** Take full-length practice exams starting at the exact morning start time of your real test, with official break lengths and no phone. Spend the entire next day reviewing every single question, including the ones you guessed right.

## Find Sikh pre-health mentors and clinical experience

Test scores open the door, but meaningful clinical experience, community seva, and thoughtful mentorship carry you through interviews.

- **Lean on your campus SSA and upperclassmen.** Ask seniors in your [local Sikh Student Association](/ssas) which local clinics, free health fairs, or Sikh community health initiatives welcome student volunteers and shadowing.
- **Tap into national USM programming.** United Sikh Movement connects students across dozens of college campuses with Sikh professionals in healthcare, law, tech, and business through conferences, Sikhi @ Work panels, and mentorship networks. If you are also weighing law or graduate alternatives, see how USM structures [free LSAT mentoring](/news/free-lsat-mentoring).
- **Prepare for identity-confident interviews.** Carrying your Sikh values and identity into healthcare is a strength, not something to hide. Read our practical guide on [navigating professional interviews with a turban or Sikh identity](/news/turban-job-interview), and [contact the USM team](/contact) if you want to get plugged into upcoming pre-health mentoring sessions.$cms$, null, $cms$/photos/prog-lsat-prep.jpg$cms$, $cms${"heading":"Connect with Sikh pre-health mentors","body":"Join the USM list for pre-med and pre-dental workshops, mentoring announcements, and Sikh student career programs."}$cms$::jsonb, null, null, null, $cms$["free mcat prep resources for students","free dat study guide pre dental","sikh pre med mentoring network","how to study for mcat without course","pre med timeline college students","first gen pre health student advice"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-careers-consulting-tech$cms$, $cms$Breaking Into Consulting, Finance, Tech, and Product as a First-Gen Sikh Student$cms$, $cms$Sikh Student Guide to Consulting, Finance, Tech and Product | USM$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Recruiting for consulting, finance, tech, and product runs earlier and faster than most first-gen students expect. Here is the exact playbook to build your network, resume, and interview edge.$cms$, $cms$If you are a first-generation Sikh college student eyeing management consulting, investment banking, corporate finance, software, or product management, you have probably noticed an unwritten truth: recruiting starts much earlier than the career fair suggests, and half the game is knowing how the calendar works.

Students whose parents already work in corporate offices hear about sophomore diversity programs, coffee chats, and case prep before they even pick a major. First-generation students often find out after applications have already closed. This guide levels the playing field by laying out the recruiting calendar, networking habits, and interview preparation that actually turn applications into offers.

## Understand the recruiting timeline by industry

Each industry runs on its own clock. Knowing when applications open keeps you ahead of the crowd.

- **Finance and investment banking:** Large banks recruit earliest, often opening summer analyst applications more than a year in advance. Freshman and sophomore insight programs, diversity summits, and spring coffee chats frequently feed directly into junior-year internship offers.
- **Management consulting:** Major consulting firms open internship and full-time applications in late summer and early fall. Spring of sophomore year is the ideal time to attend firm info sessions and start practicing case interviews.
- **Tech and product management:** Software engineering and APM (Associate Product Manager) internship recruiting ramps up from August through November, with smaller startups and mid-size companies continuing to hire through winter and spring.

## Turn your Sikh community into a warm network

Cold-applying through an online portal with zero referrals is the hardest path to an interview. Networking does not mean being fake or transactional; it means having genuine, prepared conversations with people who are a few years ahead of you.

- **Start with alumni and Sikh professionals.** Search LinkedIn for alumni from your university and Sikh professionals working at your target firms. Send a short, respectful note mentioning your shared campus or community connection and asking for fifteen minutes to learn about their path.
- **Show up to USM career spaces.** United Sikh Movement hosts career-focused gatherings like **SYNC** during SF Tech Week in San Francisco, **Sikhi @ Work** career panels spanning finance, tech, law, marketing, healthcare, and startups, and **Safal Summit** sessions where Sikh students meet founders, operators, and recruiters face to face.
- **Ask better questions on coffee chats.** Skip questions you could Google in ten seconds. Ask what surprised them most in their first six months, which skills separate strong interns from average ones, and how they prepared for interviews. Always send a brief thank-you note within twenty-four hours.

{{signup}}

## Build a resume that proves impact

Recruiters spend seconds scanning each resume. Whether you are targeting finance, consulting, or product, your resume should fit cleanly on one page and highlight measurable ownership.

- **Translate campus leadership into business language.** Running a Sikh Student Association budget, coordinating a regional conference, or leading a campus Langar drive shows project management, fundraising, logistics, and stakeholder alignment. Frame those roles with concrete actions and outcomes rather than vague descriptions.
- **Show initiative outside the classroom.** Build a small side project, join a student consulting or investment club, compete in a hackathon like [13Hacks](/news/first-sikh-hackathon-13hacks), or help a local family business modernize its operations or analytics. Real execution stands out immediately on an undergraduate resume.
- **Tailor keywords honestly.** Mirror the skills listed in the job description, whether that is financial modeling, SQL, user research, or market sizing, while keeping every claim 100 percent accurate.

## Prepare for interviews the right way

Different tracks test different muscles, and each one rewards structured practice with a partner.

1. **Consulting (case and fit interviews):** Practice breaking ambiguous business problems into clear structures, doing mental math accurately out loud, and synthesizing a crisp recommendation. Pair up with a classmate or upperclassman to run mock cases instead of only reading case books silently.
2. **Finance (technicals and deal awareness):** Master accounting fundamentals, how the three financial statements connect, valuation methods, and one recent industry deal or company you can discuss thoughtfully.
3. **Product and tech (product sense and execution):** Practice diagnosing why a metric dropped, designing a feature for a specific user group, and explaining tradeoffs clearly. If you are pursuing software engineering, pair data structures and algorithms practice with clear communication while coding.
4. **Behavioral stories (every industry):** Prepare five to six versatile stories using the Situation, Task, Action, Result framework covering leadership, conflict resolution, failure, and working under tight deadlines.

## Bring your whole Sikh identity into the room

Many Sikh students worry about how a turban, kesh, or dietary practices will be perceived in conservative finance or consulting rooms. Remember that your workplace rights are protected, and carrying your identity with quiet confidence is an asset in leadership-driven fields. Before your first superday or final round, read our practical guide on [wearing a turban in a job interview](/news/turban-job-interview).

You do not have to figure out corporate recruiting alone. Plug into your [campus SSA](/ssas), attend USM career workshops, and [reach out to the USM team](/contact) to connect with mentors who have walked the exact path you are aiming for.$cms$, null, $cms$/photos/sync-flyer.jpg$cms$, $cms${"heading":"Get Sikh career and networking invites","body":"Join the USM list for Safal Summit, Sikhi @ Work panels, SYNC networking nights, and student career guides."}$cms$::jsonb, null, null, null, $cms$["first gen student breaking into consulting","sikh student guide finance tech careers","how to land product management internship","college networking guide first gen students","sikh professionals networking mentorship","recruiting timeline consulting finance tech"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$13hacks-48-hour-hackathon-guide$cms$, $cms$13Hacks 48-Hour Playbook: Team Formation, Building, and Pitching$cms$, $cms$13Hacks 48-Hour Hackathon Playbook: Build and Pitch | USM$cms$, $cms$USM$cms$, $cms$Hackathons$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Heading to 13Hacks or your next college hackathon? Use this hour-by-hour 48-hour playbook covering team formation, scoping an MVP, working with mentors, and winning Demo Day.$cms$, $cms$When United Sikh Movement launched [13Hacks, the first Sikh hackathon in America](/news/first-sikh-hackathon-13hacks), at UC Berkeley in January 2026, 91 attendees and 26 mentors from tech, startups, product, design, and finance spent a weekend turning rough ideas into real demos. Teams like TruckMind (Venture Track winner), Manshaan AI ($2,000 prize), and DevRamp proved something every student builder should remember: winning a hackathon is less about pulling an all-nighter and more about disciplined execution over 48 hours.

Whether you are registering for the next 13Hacks or walking into your very first college hackathon, this 48-hour playbook walks through how to form a balanced team, scope a project you can actually ship, use mentors well, and deliver a pitch judges remember.

## Hours 0 to 4: form a complementary team and pick a sharp problem

The biggest mistake teams make on Friday night is stacking four people with the exact same skill set or picking a problem that is too vague to solve in a weekend.

- **Balance your roles.** A strong hackathon team usually blends a builder (frontend or backend), a product or design thinker who owns user flow and slides, and someone focused on problem validation, data, or pitching. If you are a non-CS major, read our companion guide on [doing your first hackathon with no coding experience](/news/first-hackathon-no-coding).
- **Start with a painful, specific problem.** Instead of saying "we want to use AI for healthcare," narrow down to one clear user and one painful workflow, such as helping an independent trucking dispatcher cut invoice delays or helping first-gen students match with local scholarships.
- **Lock your scope early.** Write down the single core user journey your demo must show on Sunday. Everything else goes into a "later" list.

## Hours 4 to 12: validate with mentors and build the vertical slice

At 13Hacks, 26 mentors walked the room offering candid feedback on product, engineering, and business models. Too many teams wait until Saturday night to talk to mentors, when it is already too late to pivot.

- **Pitch your one-minute concept to two mentors early.** Ask them two direct questions: "What is the biggest flaw in this idea?" and "If you were judging this on Sunday, what would make you remember it?"
- **Build one working vertical slice first.** Do not spend six hours polishing a login screen or signup page. Hardcode sample login data if needed and build the exact core feature that proves your idea works end to end.
- **Divide work cleanly.** Agree on simple interfaces early so frontend, backend, design, and pitch slides move in parallel without blocking each other.

{{signup}}

## Hours 12 to 32: iterate, cut ruthlessly, and sleep enough to think

Saturday is where projects either come alive or collapse under feature creep.

- **Run a midpoint scope check.** At the halfway mark, test what actually works right now. If a complex integration is eating hours and breaking the build, replace it with a clean, honest workflow that demonstrates the core value without crashing.
- **Keep your code deployed and backed up.** Commit to Git frequently and deploy early so you are not fighting environment bugs ten minutes before submission.
- **Protect a few hours of real sleep.** Exhausted builders introduce bugs and stumble during Q and A. Stagger rest or take a real break Saturday night so your brain is sharp for Sunday morning.

## Hours 32 to 44: freeze features and craft a winning pitch

One of the clearest lessons from 13Hacks came from DevRamp, a first-place team that credited conviction and clarity in the pitch rather than raw code complexity. Judges see dozens of demos in a row; clarity wins.

Build a tight three-to-five-minute presentation following this arc:

1. **The hook and problem (30 seconds).** Open with a real human story or concrete pain point. Make the judge feel why this matters today.
2. **The live demo (90 seconds).** Show the working product doing the one thing it does best. Record a short backup screen-capture video of the working flow in case venue Wi-Fi drops.
3. **Why it works and who wants it (60 seconds).** Explain your technical approach briefly, who the target user is, and why this solution is better than current workarounds.
4. **What comes next (30 seconds).** Share a grounded next step if the team continues building after the weekend.

## Hours 44 to 48: rehearse out loud and build lasting sangat

Practice your pitch out loud at least three times with a timer. Decide in advance who answers technical questions, who answers market questions, and who transitions between slides and the live demo.

Most importantly, remember that the trophy is only a fraction of what you take home from 13Hacks. Trade LinkedIn profiles with mentors, stay in touch with the builders at neighboring tables, and follow up with judges who gave sharp feedback. Hackathons are where co-founders, internships, and lifelong friendships start. Want to be first in line when USM announces the next 13Hacks or tech networking event? Join our list above or [connect with the USM team](/contact).$cms$, null, $cms$/photos/prog-hackathon.jpg$cms$, $cms${"heading":"Get notified about the next 13Hacks","body":"Join the USM list for early registration, team-building tips, and announcements for upcoming 13Hacks events."}$cms$::jsonb, null, null, null, $cms$["13hacks hackathon guide","48 hour hackathon playbook college","how to win a college hackathon","hackathon team formation and pitching tips","sikh hackathon uc berkeley 13hacks","how to build hackathon mvp fast"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$ai-cs-career-roadmap-college$cms$, $cms$AI and Computer Science Career Roadmap for Sikh College Students$cms$, $cms$AI and Computer Science Career Roadmap for College Students | USM$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$The tech market has changed fast in the AI era. Here is a practical year-by-year roadmap for Sikh CS, data science, and engineering students to build real projects and land internships.$cms$, $cms$Computer science and AI are still some of the highest-leverage degrees a college student can earn, but the old playbook of memorizing textbook syntax and waiting for the campus career fair no longer works on its own. Entry-level hiring has become more selective, and companies increasingly expect students to ship real software, understand how modern AI tools fit into production systems, and communicate clearly about engineering tradeoffs.

Whether you are a freshman writing your first Python script or a junior preparing for technical interviews, this roadmap breaks down what actually matters across coursework, portfolio projects, internships, and community networking.

## Year 1 and Year 2: master fundamentals and ship small, real software

Do not let AI coding assistants trick you into skipping computer science fundamentals. Engineers who understand how memory, networks, databases, and algorithms actually work under the hood use AI tools far more effectively than people who blindly paste code they cannot debug.

- **Lock in core CS classes.** Focus deeply on Data Structures and Algorithms, Computer Systems, Databases, and discrete math or probability. These classes power both technical interviews and real-world debugging.
- **Build two or three deployed projects.** Skip generic tutorial clones like a basic to-do app. Build software that solves a real problem for people you know: an event check-in tool for your campus Sikh Student Association, an automated invoice helper for a family business, or an open-source utility you actually use. Put the code on GitHub with a crisp README and a live link.
- **Compete in hackathons early.** Events like [13Hacks, USM's Sikh hackathon](/news/first-sikh-hackathon-13hacks), force you to scope an MVP, collaborate under pressure, and demo in front of experienced engineers and founders in a single weekend.

## Learn practical AI engineering skills alongside software fundamentals

Most college students who say they want to work in AI do not actually need a PhD in theoretical machine learning. There are two distinct tracks in industry today, and knowing which one fits you saves months of unfocused studying.

- **Applied AI and software engineering:** Building reliable applications on top of modern models, including API integration, structured outputs, retrieval pipelines, evaluation harnesses, latency optimization, and full-stack product engineering. Strong software engineering fundamentals plus hands-on deployment skills open the most doors for undergraduates.
- **Machine learning research and data science:** Focusing on linear algebra, statistics, model training, experimentation, and research papers. If this track excites you, email professors on your campus early to join an undergraduate research lab.

{{signup}}

## Year 2 and Year 3: build an internship recruiting engine

Landing a software engineering, data, or AI internship requires treating recruiting like a two-credit class starting in late summer.

1. **Polish a scannable technical resume.** Keep it to one page. List languages and frameworks cleanly, and write project bullets that explain what you built, what technical challenge you solved, and how real users or tests verified it.
2. **Practice technical interviews consistently.** Instead of cramming hundreds of random problems in a week, study core algorithm patterns (arrays, hash maps, trees, graphs, dynamic programming, sliding windows) steadily over a few months. Practice talking through your thought process out loud with a friend.
3. **Apply wide, including startups and mid-size firms.** Big tech companies attract massive applicant pools, while fast-growing startups, healthcare tech companies, logistics platforms, and mid-size engineering teams often give interns far more real ownership and faster interview loops.

## Build your Sikh tech network before you need a referral

Some of the best opportunities in software and startups never get posted on public job boards; they move through trusted engineers and founders.

- **Show up where Sikh builders gather.** United Sikh Movement hosts tech-centered spaces including [13Hacks](/news/first-sikh-hackathon-13hacks) and **SYNC** during SF Tech Week in San Francisco, where Sikh students meet founders, engineers, investors, and operators face to face.
- **Reach out thoughtfully to alumni.** When messaging a Sikh engineer on LinkedIn, keep it brief, reference a specific project or career step you admire, and ask a focused question rather than leading with "can you refer me."
- **Give back as you grow.** Help younger students in your [campus SSA](/ssas) debug resumes or run a campus coding workshop. Teaching strengthens your own technical clarity and builds the kind of reputation that follows you into your career.

## Stay grounded while building fast

Tech moves quickly, and it is easy to compare yourself to classmates posting internship announcements online. Focus on steady weekly shipping, strong fundamentals, and genuine relationships. If you are also exploring product management, consulting, or finance alongside engineering, read our [guide to breaking into consulting, finance, tech, and product](/news/sikh-careers-consulting-tech), or [contact USM](/contact) to get plugged into upcoming Sikh tech events.$cms$, null, $cms$/photos/prog-hackathon.jpg$cms$, $cms${"heading":"Get Sikh tech and hackathon updates","body":"Join the USM list for 13Hacks, SYNC networking nights, AI builder workshops, and Sikh tech mentorship."}$cms$::jsonb, null, null, null, $cms$["ai computer science career roadmap college","how to land software engineering internship","cs student portfolio projects ai","sikh tech community college students","entry level ai engineering skills college","tech networking for college students"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$first-year-ssa-funding-playbook$cms$, $cms$First-Year SSA Playbook: Constitution, University Funding, and Board Roles$cms$, $cms$First-Year SSA Playbook: Constitution, Funding and Board Roles | USM$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Launching or rebuilding a Sikh Student Association on campus? Follow this practical first-year playbook for writing a constitution, unlocking student government funding, and structuring board roles.$cms$, $cms$Starting or reviving a Sikh Student Association (SSA) on your college campus is one of the most rewarding things you can do as an undergraduate. For many students who arrive on campus knowing zero other Sikhs, walking into an SSA meeting is the moment college starts feeling like home.

At the same time, running a recognized student organization involves real university paperwork: constitutions, faculty advisors, student government budgets, and room reservations. When new boards try to invent everything from scratch, burnout hits fast. This first-year playbook distills what works across United Sikh Movement's nationwide network of Sikh Student Associations so your chapter starts organized and lasts long after you graduate.

## Step 1: secure university recognition and write a clean constitution

Every university's Student Activities or Campus Life office has a checklist for new student organizations. Usually you need a handful of founding student members, a faculty or staff advisor, and a written constitution.

Keep your SSA constitution clear, practical, and easy for future boards to follow:

- **Mission statement:** Ground your chapter in welcoming all students to learn about Sikhi, build community (sangat), serve campus and local neighbors (seva), and support student growth. Make sure your membership clause satisfies university nondiscrimination policies so recognition goes through smoothly.
- **Officer titles and duties:** Define who chairs meetings, who handles university finances, who manages event logistics, and who runs communications.
- **Elections and transition:** Write down when annual elections happen (ideally mid-spring, not finals week) and require outgoing officers to hand over passwords, budget records, and vendor contacts before summer break.
- **Faculty advisor:** Look for a supportive professor or campus staff member in religious studies, South Asian studies, engineering, student affairs, or multicultural life. An advisor does not need to be Sikh; they just need to care about students and sign university forms reliably.

## Step 2: unlock university funding instead of paying out of pocket

One of the biggest rookie mistakes new SSA boards make is funding pizza, chai, and supplies out of their own pockets. Almost every college allocates student activity fees to recognized clubs.

- **Learn the Student Government (ASG/SGA) funding calendar.** Most student governments have strict deadlines for semester budgets or per-event funding requests, often weeks before the event date. Put every funding deadline on a shared board calendar on day one.
- **Tap multicultural and interfaith campus funds.** Beyond general student government, check your Office of Multicultural Affairs, Interfaith Center, Student Life Programming Board, and academic departments for co-sponsorship grants, especially for educational events like Sikh Awareness Month or Langar on Campus.
- **Partner with your local gurdwara thoughtfully.** Local gurdwaras and Sikh families love supporting college youth when asked respectfully and well in advance. Share a clear event flyer, thank donors publicly, and invite community elders to attend when appropriate.

{{signup}}

## Step 3: structure lean, accountable board roles

In year one, a smaller, committed board of four to six students beats a bloated board of fifteen where nobody knows who owns what.

- **President:** Sets the semester vision, runs crisp weekly board meetings, manages the relationship with the university advisor, and connects with neighboring SSAs and USM regional coordinators.
- **Vice President / Operations:** Owns room bookings, campus event forms, food permits, and day-of run-of-show checklists.
- **Treasurer:** Tracks every receipt, submits student government budget proposals, manages reimbursements, and keeps the club bank or campus account clean.
- **Marketing and Outreach:** Runs the Instagram page, designs flyers, manages the chapter email list or GroupMe, and coordinates tabling during freshman orientation and club fairs.
- **Seva and Programming Chair:** Plans campus service projects, educational workshops, and social mixers so events stay balanced across Simran, Seva, Sangat, and Academics.

## Step 4: nail your first semester rhythm

You do not need twenty events to build a thriving SSA. Aim for consistency over exhaustion:

1. **Club fair tabling with an easy signup QR code.** Collect names, emails, and phone numbers on a simple form and message new signups within forty-eight hours.
2. **One low-pressure welcome social in Week 2 or 3.** Chai, samosas, and icebreakers get freshmen in the door far better than a stiff lecture.
3. **One signature campus event per semester.** Pick one flagship event, such as Turban Day, Langar on Campus, or an inter-SSA mixer, and execute it well.
4. **Biweekly or monthly study nights and discussions.** Consistent low-budget touchpoints keep members connected between big events.

## You do not have to build alone

United Sikh Movement exists so no SSA board has to operate as an island. Across USM's leadership retreats, 65+ participants from 18 SSAs came together to share organizing systems, and 95% said they felt more confident leading their chapter afterward, backed by a national network of 120+ board members trading playbooks in real time.

If you are starting a chapter from scratch, visit our [Start an SSA page](/start-an-ssa), check our [national SSA directory](/ssas) to connect with nearby campuses, or [reach out to the USM team](/contact) for hands-on support.$cms$, null, $cms$/photos/prog-leadership-retreat.jpg$cms$, $cms${"heading":"Get SSA leader playbooks and invites","body":"Join the USM list for SSA board retreats, chapter funding tips, and national Sikh student organizing resources."}$cms$::jsonb, null, null, null, $cms$["how to start a sikh student association","ssa constitution template college","student organization university funding guide","sikh student association board roles","first year college club playbook","run a sikh student association campus"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$ssa-campus-event-ideas-guide$cms$, $cms$12 High-Impact SSA Event Ideas: Langar on Campus, Turban Day, and Inter-SSA Collabs$cms$, $cms$12 High-Impact Sikh Student Association Event Ideas | USM$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Need fresh, proven event ideas for your Sikh Student Association? Here are 12 high-impact campus events spanning seva, education, social sangat, and inter-SSA collaborations.$cms$, $cms$Every Sikh Student Association board hits the same question at the start of each semester: what events will actually bring Sikh students together, educate the broader campus, and avoid burning out our officers?

The strongest campus chapters build a balanced semester calendar across four pillars: Simran (spirituality), Seva (service), Sangat (community), and Academics or career growth. Below are 12 proven, high-impact SSA event ideas you can adapt to a big state university or a brand-new chapter of ten students.

## Flagship campus-wide events (high visibility and education)

### 1. Langar on Campus
Serving a free, warm vegetarian meal in a central campus quad is one of the most welcoming ways to share Sikh values of equality and community service. Coordinate early with university dining or environmental health offices on food-handling permits, partner with a local gurdwara or approved caterer, and set up simple poster boards explaining the tradition of Langar so classmates learn while they eat.

### 2. Turban Day (Dastar Tying)
Set up a booth on a busy campus walkway with mirrors, freshly ironed dastars, and friendly volunteers ready to tie turbans on classmates who want to learn. Pair the experience with short conversation cards explaining why Sikhs wear the turban, what it represents, and how Sikh students practice their identity on campus.

### 3. Sikh Awareness Month speaker panel or gallery walk
Co-sponsor an evening panel or daytime photo exhibition with your university's multicultural center or religious studies department. Feature local Sikh community leaders, civil rights advocates, or professors discussing Sikh history, diaspora contributions, and everyday campus inclusion.

### 4. Cha and Charcha (Chai and Conversation)
Host an open, welcoming evening with fresh chai and light snacks centered on one honest discussion topic, such as balancing family expectations with your major, navigating college as a Sikh student, or reflecting on a short passage of Sikh history.

{{signup}}

## Seva and community service events

### 5. Campus and neighborhood food or hygiene kit packing
Reserve a student union room, play uplifting music, and invite both SSA members and non-Sikh classmates to assemble care kits or nonperishable food bags for a local shelter. Hands-on seva events are easy to fund through university service grants and immediately bond new members.

### 6. Local gurdwara carpool and seva morning
Many freshmen without cars miss visiting the gurdwara after moving away from home. Organize a Saturday or Sunday morning carpool from the dorms to the nearest gurdwara for kirtan, Langar seva, and lunch together afterward.

### 7. High school Sikh youth college prep workshop
Partner with a nearby gurdwara or Khalsa school to host a free weekend workshop where your college SSA members review college essays, explain FAFSA basics, and answer honest questions from Sikh high schoolers and parents.

## Sangat and social events (low friction, high retention)

### 8. Welcome Week samosa and games night
Keep your first event of the term effortless and welcoming. Board games, trivia, chai, and samosas give shy freshmen an easy way to meet upperclassmen without feeling put on the spot.

### 9. Finals week study jam with late-night chai
Book a quiet library group room or student lounge during midterms or finals, bring snacks and tea, and turn solo stress into shared momentum. Academic support nights show parents and university advisors that your SSA invests in student success.

### 10. Intramural sports team or weekend hike
Sign up an SSA intramural basketball, volleyball, or soccer team, or organize a morning hike at a nearby park. Active outdoor socials bring in students who might not normally attend evening meetings.

## Career and inter-SSA collaboration events

### 11. Sikh alumni career night and resume review
Invite four or five local Sikh professionals across healthcare, engineering, law, finance, and entrepreneurship for a candid Q and A followed by small-group resume reviews. Students walk away with real mentors, and alumni love staying connected to campus life.

### 12. Regional inter-SSA mixer or conference carpool
You do not have to host every big event alone. Partner with two or three SSAs within driving distance for a joint dinner, regional seva day, or carpool to a USM Inter-SSA Conference (last year's series brought together 300+ students across three regions and 23 speakers).

## Make every event easier to run

Start small, pick three or four events you can execute with care, and document your checklists for next year's board. If you are building your chapter's foundation, pair this list with our [First-Year SSA Constitution and Funding Playbook](/news/first-year-ssa-funding-playbook), explore nearby chapters in the [USM SSA directory](/ssas), or [contact USM](/contact) to coordinate regional collaborations.$cms$, null, $cms$/photos/prog-national-conference.jpg$cms$, $cms${"heading":"Get SSA event toolkits and ideas","body":"Join the USM list for campus event guides, regional SSA conference updates, and chapter collaboration resources."}$cms$::jsonb, null, null, null, $cms$["sikh student association event ideas","how to host langar on campus","turban day college campus guide","sikh awareness month campus events","inter ssa collaboration ideas","college ssa programming calendar"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-summer-camps-retreats-guide$cms$, $cms$Camp Kudrat and North America Sikh Summer Retreats Guide for College Students$cms$, $cms$Camp Kudrat and Sikh Summer Retreats Guide for College Students | USM$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Looking for a Sikh summer camp or college retreat in North America? Learn what happens at USM's Camp Kudrat, how to choose the right Sikh retreat, and how to prepare.$cms$, $cms$During the academic year, college life moves at full speed: midterms, internship applications, part-time jobs, and endless notifications. By the time summer or a semester break arrives, many Sikh college students realize they crave something deeper than another networking mixer: a few quiet days in nature with genuine sangat, honest conversations, and space to reconnect with Sikhi without distractions.

That is exactly why Sikh summer camps and young-adult retreats across North America have become defining experiences for so many students. Whether you grew up attending Gurmat camps as a kid or have never been to a Sikh retreat in your life, this guide explains what to expect at USM's **Camp Kudrat**, how to choose the right North American Sikh retreat for your stage of life, and how to prepare so you get the most out of the weekend.

## What makes Camp Kudrat different

**Camp Kudrat** is United Sikh Movement's annual Sikhi retreat in nature, built specifically for college-aged Sikh youth and young adults. The heart of Camp Kudrat is simple and intentional: phones go away, nature slows everything down, and sangat takes center stage.

While exact schedules vary by year and location, a typical Camp Kudrat experience centers on four elements:

- **Morning and evening sangat:** Starting the day together with nitnem and kirtan in an outdoor or retreat-lodge setting, welcoming both lifelong practitioners and students who are just learning to build a daily routine.
- **Honest, practical workshops:** Small-group discussions led by approachable facilitators covering everyday topics like grounding your identity in college, carrying Sikh values into demanding careers, mental resilience, and building meaningful community.
- **Outdoor activities and shared meals:** Hiking, campfires, team games, and cooking or serving Langar together, which turns strangers from different universities into close friends within twenty-four hours.
- **Real digital detox:** Stepping away from social media, emails, and campus noise for a few days so you can actually listen, reflect, and rest.

## Types of Sikh camps and retreats across North America

Beyond Camp Kudrat, North America has a rich ecosystem of Sikh camps and retreats across the United States and Canada. Because dates, age ranges, and registration windows shift every year, always confirm current details on each organizer's official website. Broadly, college students and young adults look for three formats:

1. **Young-adult spiritual and nature retreats:** Multi-day retreats (like Camp Kudrat and regional Gurmat retreats) designed for ages 18 and up, focused on reflection, kirtan, discussions, and unplugging in nature.
2. **SSA leadership retreats and conferences:** Weekend gatherings focused on equipping campus leaders. USM's regional leadership retreats have brought together 65+ participants from 18 SSAs (with 95% reporting stronger confidence leading their chapter afterward), alongside Inter-SSA Conferences that unite hundreds of students across regions.
3. **Counselor and sevadaar roles at youth camps:** If you loved Sikh youth camps growing up, volunteering as a cabin counselor or workshop facilitator at a local summer Gurmat camp is one of the best ways to practice seva while mentoring younger Sikh kids.


{{signup}}

## Common worries first-time attendees have (and the honest reality)

Many college students hesitate to sign up for a Sikh retreat because of the same three myths:

- **"I do not know enough about Sikhi to fit in."** Every strong Sikh young-adult retreat welcomes students at every point in their journey. Asking honest questions is encouraged, never judged.
- **"I do not know anyone going."** A large share of attendees register solo. Shared cabins, small discussion circles, and group seva make it easy to meet people within the first hour.
- **"I might not be able to afford registration or travel."** Always check whether the retreat offers early-bird tiers, student stipends, or regional carpools through campus SSAs. Never let cost stop you from reaching out to organizers privately to ask about support.

## How to prepare for your first Sikh retreat

Once you register, a little preparation makes the experience smoother from start to finish:

- **Pack thoughtfully for nature and divaan:** Bring modest, comfortable clothing for sitting on the floor during kirtan, layers for cool mornings or evenings outdoors, sturdy walking shoes, a reusable water bottle, and a notebook and pen for reflections.
- **Coordinate carpools early:** Ask your [campus Sikh Student Association](/ssas) or regional group chat who else is heading to the retreat so you can split gas and arrive together.
- **Come with one clear intention:** Before you put your phone away, write down one question you want to sit with over the weekend, whether it is about your personal routine, your career direction, or the friendships you want to build back on campus.
- **Plan one small habit to bring home:** The best part of any Sikh retreat is what survives Monday morning. Pick one simple anchor before you leave camp, like a weekly kirtan playlist walk, a Sunday gurdwara visit with new friends, or showing up consistently to your campus SSA, so the sangat stays with you all semester.

## Stay in the loop for the next retreat

Retreat spots fill quickly once registration opens, and USM announces Camp Kudrat, regional leadership retreats, and Inter-SSA Conferences to our email list first. Join the list above, read more about [how USM supports Sikh students nationwide](/news/what-is-united-sikh-movement), or [contact our volunteer team](/contact) if you have questions about attending or volunteering.$cms$, null, $cms$/photos/prog-camp-kudrat.jpg$cms$, $cms${"heading":"Get Camp Kudrat and retreat alerts","body":"Join the USM list for early registration announcements for Camp Kudrat, leadership retreats, and regional conferences."}$cms$::jsonb, null, null, null, $cms$["sikh summer camps north america college","camp kudrat united sikh movement","sikh youth retreat college students","sikh spiritual retreat young adults","what to expect at a sikh camp","sikh leadership retreats for students"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$khudrang-roots-diaspora-seva$cms$, $cms$Khudrang Roots and Diaspora Seva: Serving Locally and in Punjab as a College Student$cms$, $cms$Khudrang Roots and Diaspora Seva Guide for Sikh Students | USM$cms$, $cms$USM$cms$, $cms$Activism & News$cms$, $cms$2026-12-19$cms$::timestamptz, $cms$Want to turn Sikh values of seva into real, sustainable impact on campus, in your home city, and in Punjab? Explore USM's Khudrang Roots approach and ethical diaspora seva principles.$cms$, $cms$For Sikh college students growing up in the diaspora, seva (selfless service) is one of the first values we learn at the gurdwara, yet it is often the hardest value to practice consistently once we leave home for college. Between classes, jobs, and living miles from family, many students want to serve both their local campus communities and their ancestral roots in Punjab, without falling into shallow, one-off charity.

Through initiatives like **Khudrang Roots** and campus-level seva across United Sikh Movement's nationwide network of Sikh Student Associations, Sikh youth are rethinking what thoughtful, lasting diaspora service looks like. This guide lays out practical principles for ethical seva, how to run meaningful service projects right where you live, and how to engage with heritage and service initiatives connected to Punjab responsibly.

## What Khudrang Roots represents

**Khudrang Roots** reflects a simple conviction at the heart of USM: staying connected to your heritage and serving your community belong together. For diaspora youth, reconnecting with Punjabi language, Sikh heritage, and grassroots community work in Punjab is not about nostalgia or photo ops. It is about humility, listening closely to local communities, and building long-term partnerships that outlast any single trip or semester.

Whether you participate in a formal heritage and seva initiative or organize a local service project through your campus SSA, the same core mindset applies: show up to learn first, serve alongside local leaders rather than above them, and focus on dignity and sustainability.

## Four principles of ethical diaspora seva

Good intentions are not enough on their own. Before launching a campus fundraiser or joining a service trip to Punjab, run your plans through four practical checks:

- **Listen to local needs before designing solutions.** Whether you are serving unhoused neighbors two blocks from your university or supporting a grassroots education or health initiative in Punjab, ask local organizers what they actually need instead of assuming from afar.
- **Prioritize continuity over one-day spectacle.** One well-coordinated monthly food drive or a recurring tutoring partnership creates far more trust than an unannounced one-time drop-off.
- **Practice transparency with every donated dollar.** If your SSA raises funds for a local shelter or a vetted nonprofit working in Punjab, verify the recipient organization's registration, track every receipt openly, and share a clear post-event impact summary with everyone who contributed.
- **Center dignity, never self-promotion.** Take photos respectfully and only with consent. Seva is about uplifting the community, not turning someone else's hardship into a resume bullet or social media highlight reel.

{{signup}}

## High-impact local seva projects you can start on campus this semester

You do not need a plane ticket to make a measurable difference. Some of the most impactful seva happens within five miles of your dorm:

1. **Partnered Langar and hot meal distribution:** Coordinate with established campus food pantries or local soup kitchens to cook and serve nutritious vegetarian meals consistently throughout the semester.
2. **Free youth tutoring and college-prep mentoring:** Many Sikh and immigrant families in your university's surrounding city have high schoolers navigating SATs, college essays, and FAFSA for the first time. A weekly SSA tutoring hour costs nothing and changes trajectories.
3. **Senior and community tech-literacy clinics:** Host a Saturday afternoon at a local gurdwara helping elders navigate healthcare portals, smartphone safety, scam prevention, and translation tools.
4. **Civic and campus inclusion advocacy:** After moments of bias or hate crimes affecting Sikh students, USM and partner SSAs have mobilized university administrators and campus police toward practical Sikh awareness trainings. Advocacy that makes campuses safer for younger students is a vital form of seva.

## Engaging with Punjab heritage and service thoughtfully

If you are planning to visit Punjab during a summer or winter break, or hoping to join a structured diaspora heritage and seva cohort, prepare with care:

- **Vet grassroots partners thoroughly.** Look for transparent, locally led organizations in Punjab working on education, clean water, rural healthcare, environmental stewardship, or youth mentorship, and verify their track record before donating or volunteering.
- **Invest in language and cultural humility.** Even basic conversational Punjabi and a willingness to listen patiently to village elders, teachers, and local volunteers deepen your understanding far more than arriving with rigid assumptions.
- **Bring the lessons back home.** The real measure of a heritage or seva experience is how you live once you return to your university: how you treat classmates, how you show up for your campus SSA, and how you steward your future career skills in service of others.

## Get involved with USM's seva network

Seva is always stronger when done in sangat. Explore how chapters across the country are organizing service and campus events in our [12 High-Impact SSA Event Ideas guide](/news/ssa-campus-event-ideas-guide), find your campus chapter in the [USM SSA directory](/ssas), or [contact the USM team](/contact) to stay connected with Khudrang Roots and upcoming diaspora seva initiatives.$cms$, null, $cms$/photos/prog-khudrang-roots.jpg$cms$, $cms${"heading":"Join USM seva and Khudrang Roots updates","body":"Get updates on Khudrang Roots, campus seva drives, and diaspora community service projects from USM."}$cms$::jsonb, null, null, null, $cms$["khudrang roots united sikh movement","sikh diaspora seva punjab college students","sikh community service ideas college","ethical volunteer trips punjab students","how to organize campus seva project","seva and heritage programs sikh youth"]$cms$::jsonb, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$west-coast-sikh-conference-2026$cms$, $cms$The 13th Annual USM Conference at USC: November 6–8, 2026$cms$, $cms$Sikh Student Conference 2026 at USC, Nov 6 to 8 | USM$cms$, $cms$USM$cms$, $cms$Events$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$Three days of speakers, workshops, and sangat with Sikh students from across the country, hosted at the University of Southern California. A recap of the weekend, and how to hear about the next one.$cms$, $cms$
From **November 6–8, 2026**, United Sikh Movement brought its 13th annual conference to the **University of Southern California** in Los Angeles: three days of speakers, workshops, and sangat with Sikh students from across the country.

This is the conference USM has been running, in one form or another, since a few students first got Southern California SSAs in a room together. It remains where students come to hear from speakers, learn in workshops, and find sangat beyond their own campus.

## What the weekend was built around

The program centered on three things:

- **Speakers who have walked the path.** Sikh professionals, founders, and community leaders who talk honestly about careers, identity, and what they wish they had known at your age.
- **Workshops you actually use.** Practical sessions you can take back to your classes, your career search, and your SSA.
- **Sangat.** Three days with Sikh students who get it, the part people remember most.

Earlier Inter-SSA Conferences brought together **300+ students across three regions** (110 on the West Coast alone) and **23 speakers**. The West Coast Conference is the flagship of that series.

## Who the conference is for

- **Any Sikh college student.** You do not need to be on an SSA board, and your campus does not need to have an SSA at all.
- **SSA board members** who want to trade playbooks with chapters that have already figured out the thing you are stuck on.
- **Students who feel a little disconnected** from Sikhi or from the Sikh community on campus.

{{signup}}

## Why a Sikh student conference matters

![Students from SSAs across the country at a USM Inter-SSA Conference](/photos/prog-national-conference.jpg "A USM Inter-SSA Conference.")

Most Sikh students are one of a handful of Sikhs in their lecture hall, their internship, or their dorm. That is not a problem to fix, but it does mean that the conversations that matter most (how to carry your Sikhi into a demanding career, how to keep your kes in a field where no one else does, how to lead an SSA without burning out) often happen alone.

A conference puts those conversations in one room, with students from other schools and Sikh professionals who have been through them. That is also why USM exists: [we are the largest Sikh student network in America](/news/what-is-united-sikh-movement), with 40+ SSAs, and the conference is where the whole network shows up at once.

## What's next

Registration for this year's West Coast Conference is closed. To hear when the next conference or retreat opens, join the list below, or [browse upcoming events](/events).

Questions about future weekends? [Contact the USM team](/contact). We are all volunteers and former students ourselves, and we are happy to help.
$cms$, null, $cms$/photos/prog-national-conference.jpg$cms$, $cms${"heading":"Hear about the next conference","body":"Join the list for future USM conferences, retreats, and speaker announcements. About once a month, no spam."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sync-sikh-sf-tech-week$cms$, $cms$SYNC: The Only Sikh Space at SF Tech Week (October 6, San Francisco)$cms$, $cms$SYNC: Sikh Tech Networking at SF Tech Week 2026$cms$, $cms$USM$cms$, $cms$Events$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$One evening, one room: Sikh founders, engineers, investors, operators, and students meeting the Bay Area tech ecosystem during SF Tech Week on October 6, 2026. A look back, and how to hear about the next one.$cms$, $cms$
What if one evening could introduce you to the people, ideas, and connections you didn't know you were missing?

That was the idea behind **SYNC**, a United Sikh Movement event and the **only Sikh space during SF Tech Week**, one of the Bay Area's biggest gatherings of builders, founders, investors, and innovators.

- **When:** Tuesday, October 6, 2026 · 6–9 PM
- **Where:** San Francisco
- **Who:** Founders, engineers, investors, operators, students, creatives, and anyone curious about what is being built next
- **Featuring:** Apple, NVIDIA, Meta, Mercor, and more

## Why a Sikh space at SF Tech Week?

SF Tech Week fills the city with hundreds of events. Plenty of them are great. But if you are Sikh, you know the feeling of walking into a room where you are the only one with a dastar, or the only one who knows what langar is, and spending the first half hour explaining yourself before you get to talk about what you are building.

SYNC flips that. For one evening, the Sikh community meets the tech ecosystem on its own terms.

## More than networking

SYNC is inspired by **sangat**: the Sikh idea that who you surround yourself with shapes who you become. So the goal is not to swap LinkedIn profiles and leave. It is to be in a room with people who are building, creating, investing, and thinking about what comes next, and to know you are part of a community doing it together.

The evening was built around:

- **Conversations across career stages.** Students next to founders; engineers next to investors.
- **Collaboration.** Co-founders, first hires, mentors, and advisors have all been found at smaller events than this.
- **Community.** A room where your identity is the starting point, not the thing you have to explain.

{{signup}}

## Where SYNC comes from

SYNC grows out of the same belief behind [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks): Sikh students and professionals do their best work in spaces that are both **values-driven and opportunity-rich**. At 13Hacks, that meant a weekend where students formed teams, learned from mentors across tech and startups, and pitched real products, including [TruckMind, a startup that won the Venture Track](/news/first-sikh-hackathon-13hacks).

SYNC takes that energy to the professional side of the Bay Area.

## Who it is for

- **Founders and early employees** looking for talent, collaborators, or people who understand the path.
- **Engineers, PMs, designers, and operators** who want to meet Sikhs across the industry.
- **Investors** who want to meet the next generation of Sikh builders.
- **Students** who want to see what is possible, and meet people who will pick up the phone later.

## What's next

SYNC on October 6 was the first of its kind. RSVP for that night is closed. Join the list below to hear about the next Sikh tech or founder event from USM.

![SYNC: SF Tech Week Networking Night, hosted by United Sikh Movement, featuring Apple, NVIDIA, Meta, Mercor, and more](/photos/sync-flyer.jpg "SYNC: SF Tech Week Networking Night, hosted by United Sikh Movement.")
$cms$, null, $cms$/photos/sync-flyer.jpg$cms$, $cms${"heading":"Get invited to the next SYNC","body":"Join the list to hear about future Sikh tech and founder events. About once a month, no spam."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$first-sikh-hackathon-13hacks$cms$, $cms$Inside 13Hacks, the First Sikh Hackathon, and the Startup That Won Its Venture Track$cms$, $cms$The First Sikh Hackathon: 13Hacks at UC Berkeley$cms$, $cms$USM$cms$, $cms$Hackathons$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$91 attendees, 26 mentors, three days at UC Berkeley, and TruckMind, a transportation startup that walked away with the Venture Track. Here is what happened at the first Sikh hackathon.$cms$, $cms$
In January 2026, United Sikh Movement did something no one had done before: it hosted a hackathon built by and for Sikh students. **13Hacks** ran for three days, January 23–25, at **UC Berkeley**, and brought together **91 attendees** and **26 mentors** from across tech, startups, product, design, and finance.

It was the first Sikh-hosted hackathon in America. It will not be the last.

## What 13Hacks was (and wasn't)

13Hacks was billed as **the Sikh Innovation Sprint**, and that framing mattered. It was open to **all majors, with no coding experience required**. Teams were built around a mix of skills: engineers, designers, business students, future lawyers, because that is what real companies look like.

Over the weekend, participants moved through:

- **Team formation** on day one
- **Hands-on workshops** on the skills they needed to build
- **Late-night hacking**
- **Fireside chats and AMAs** with mentors and community leaders
- **Demos and final pitches** in front of judges

The judges were **Jagjot (JJ) Singh, Dilpreet Sahota, Sargun Kaur, and Navneet Kaur**, and mentors included Sikh leaders across IT, cybersecurity, product, and startups. Organizers **Gursimar Kaur, Puneet Kaur Cheema, and Harsimran Kaur** ran the weekend.

## The startup: TruckMind

The team that won the **Venture Track** was **TruckMind**, a unified transportation platform that brings dispatch, safety, compliance, and back-office automation into one system for carriers.

At 13Hacks, the team showcased TruckMind's **safety compliance module**, focused on do-it-yourself **driver qualification (DQ) file management**. The goal: help trucking carriers move off spreadsheets and reactive workflows toward safety operations that are self-serve and audit-ready, without relying on outside consultants.

In the team's own words after the event, the judges' feedback "reinforced our belief that safety compliance needs to be preventive, operator-friendly, and built for real-world use."

The TruckMind team at 13Hacks: **Gurtej Sahota, Jugraj Singh, Parampreet Singh, Gurvir Virk, and Harpreet Kaur.**

There is something fitting about it. Trucking is an industry where Sikh Americans have a large presence, and one many Sikh families know from the inside. A team of young Sikhs building modern software for it, and getting feedback from Sikh judges and mentors who understood both the tech and the industry, is exactly the kind of thing 13Hacks was designed to make possible.

{{signup}}

## Manshaan AI: a $2,000 prize

![Team Manshaan AI on stage at 13Hacks holding their award plaques and a $2,000 check](/photos/13hacks-manshaan-ai.jpg "Team Manshaan AI with their $2,000 prize at 13Hacks, January 25, 2026.")

On the final day, team **Manshaan AI** took home a **$2,000 prize**, plus award plaques for every member. It was one of several winning teams from a weekend where the bar for pitches was high.

## First place: "be delusional"

Another winning team, **DevRamp**, took first place with a lesson worth repeating. Team member Bhajneek Anand, a data science student at UCSD, wrote afterward that it was his first hackathon, and that one judge's advice stuck: **be delusional**, in your vision, and in what you want to achieve.

His biggest takeaway was not technical:

> If you're not technical, stop forcing yourself to code. Work on the pitch. Focus on the design. Map out the business model. Do what you're actually good at.

His team won, he said, because they fully understood their product's market, competitors, and customers. "Technical execution mattered, but conviction and clarity won the judges over."

If you have never done a hackathon and that sounds like something you could do, we wrote a whole guide: [How to do your first hackathon with no coding experience](/news/first-hackathon-no-coding).

## Why a Sikh hackathon?

Because Sikh students belong at the front of technical innovation, and a community built around them can help them get there.

Hackathons are where a lot of people get their first internship lead, first co-founder, or first taste of building something real. But plenty of students never go, because they assume they are not "technical enough," or they do not know anyone going. 13Hacks removed both barriers: no coding required, and a room full of people who share your values.

In the words of the USM team afterward: 13Hacks was proof of what is possible when we create spaces that are both values-driven and opportunity-rich.

## What's next

Want to hear about the next 13Hacks? Join the list below. The same energy went professional at [SYNC, the Sikh space at SF Tech Week](/news/sync-sikh-sf-tech-week).
$cms$, null, $cms$/photos/prog-hackathon.jpg$cms$, $cms${"heading":"Hear about the next 13Hacks first","body":"Join the list for news about future USM hackathons."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$what-is-united-sikh-movement$cms$, $cms$What Is United Sikh Movement? America’s Largest Sikh Student Network, Explained$cms$, $cms$What Is United Sikh Movement (USM)?$cms$, $cms$USM$cms$, $cms$Activism & News$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$Started by four students in Southern California, USM is now a network of 40+ SSAs helping Sikh youth grow professionally, personally, and spiritually. Here is what we do and how to get involved.$cms$, $cms$
**United Sikh Movement (USM)** is a national nonprofit that connects and supports Sikh college students across the United States. With **40+ SSAs**, it is the **largest Sikh student network in America**, and the second largest in the world.

If you have been to a Sikh Student Association event, a Gurmat camp, a Sikh hackathon, or a Sikh student conference in the last few years, there is a good chance USM was part of it.

## How USM started

It started with four students who wanted more for Sikh student life.

Sikh students across California were carrying the same weight alone: excelling in class while staying true to their identity, searching for mentors who understood their journey, and building careers without compromising their values. Sikh Student Associations existed on many campuses, but each one was an island.

So a handful of students decided the islands should be a network. What began as Southern California chapters gathering for divaans grew, chapter by chapter, into a national network, and then into something bigger.

## What USM does

USM is built on four pillars: **Simran** (spirituality), **Seva** (service), **Sangat** (community), and **Academics**. In practice, that looks like three kinds of programs.

![A session at Camp Kudrat](/photos/prog-camp-kudrat.jpg "Camp Kudrat, USM's annual Sikhi retreat.")

### Sikhi development

- **[Camp Kudrat](/news/camp-kudrat-recap)**, an annual Sikhi retreat in nature: nitnem, kirtan, workshops, and sangat, with phones put away.
- **The Gurmat Sangeet Initiative**, including a 10-week course that became an official UC Davis offering, with **250+ attendees in Fall 2025**.
- **The [Salok Mahala 9 series](/news/salok-mahala-9-meaning)**, where youth facilitators trained with Sikh Dharmsal lead workshops on Guru Tegh Bahadur Ji's teachings.

### Professional development

- **[13Hacks](/news/first-sikh-hackathon-13hacks)**, the first Sikh hackathon in America: 91 attendees and 26 mentors.
- **[Free LSAT mentoring and prep](/news/free-lsat-mentoring)** from Sikhs who scored in the 97th percentile and above, with the Sikh Legal Society.
- **[SYNC](/news/sync-sikh-sf-tech-week)**, the Sikh space at SF Tech Week.

![Participants and mentors at 13Hacks, the first Sikh hackathon, at UC Berkeley](/photos/prog-hackathon.jpg "13Hacks at UC Berkeley: 91 attendees and 26 mentors.")

### The SSA network

- **Conferences** that put every chapter in one room, [including the 13th annual conference at USC](/news/west-coast-sikh-conference-2026).
- **Leadership retreats** for SSA board members: 65+ participants from 18 SSAs this year, and 95% said they felt more confident leading their chapter afterward.
- **A national network** of 120+ board members who share playbooks in real time.
- **Advocacy.** After the hate crime at SJSU, USM mobilized West Coast schools toward Sikh awareness trainings with UC and CSU administrators and university police.

![SSA board members at a USM leadership retreat](/photos/prog-leadership-retreat.jpg "SSA board members at a USM leadership retreat.")

{{signup}}

## Who runs USM?

USM is **100% volunteer-led**, with regional teams across the West Coast, Midwest, and East Coast, plus student sevadaars across the network. Most of them were students in an SSA not long ago. USM is a registered 501(c)(3).

## How to get involved

- **If you are a student:** [find the SSA on your campus](/ssas), or come to a USM event. You do not need to be on a board.
- **If your campus has no SSA:** [we will help you start one](/start-an-ssa).
- **If you are a professional:** mentor at 13Hacks, speak at a conference, or come to SYNC.
- **If you want to support Sikh students:** [donate](/donate). It goes directly to programs.

## The short version

USM exists so no Sikh student has to choose between going far and staying rooted. With mentorship from Sikhs who have walked the path and programs built around what students actually need, USM is helping a generation carry their Sikhi into every room they walk into.
$cms$, null, $cms$/photos/hero.jpg$cms$, $cms${"heading":"Stay connected to the movement","body":"One email a month: events near you, new programs, and stories from Sikh students across the country."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$free-lsat-mentoring$cms$, $cms$Free LSAT Mentoring From Sikhs Who Scored in the 97th Percentile$cms$, $cms$Free LSAT Prep and Mentoring for Sikh Students$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$LSAT courses can cost thousands. USM and the Sikh Legal Society offer free LSAT mentoring and prep led by Sikhs who scored in the 97th percentile and above. Here is how it works and how to join.$cms$, $cms$
Law school is expensive before you ever set foot in a classroom. Commercial LSAT courses and private tutors can run into the thousands of dollars, and for a lot of first-generation students, that is the first wall between them and a legal career.

United Sikh Movement offers **free LSAT mentoring and prep**, led by Sikhs who scored in the **97th percentile and above**, in partnership with the **[Sikh Legal Society](https://www.sikhlegalsociety.org/)**.

[Sign up for LSAT prep](/programs/lsat-prep#signup)

## What you get

- **Mentors who have done it.** Your mentors scored in the 97th percentile or higher. They know what the test rewards and where people lose points.
- **It is free.** No course fee, no upsell.
- **People who get where you are coming from.** Mentors are Sikhs who have navigated the same questions you are: how to explain this path to family, how to find your place in a field with few Sikhs, and how to keep your identity front and center while doing it.
- **A path forward.** Through the Sikh Legal Society, a collective of Sikh students and young professionals in law, you can connect with attorneys, peers in law school, and resources for the application process.

## Who it is for

- College students and recent grads **thinking about law school**
- Students who have **started studying** and want structure or accountability
- Anyone who has been **priced out** of commercial prep

You do not need to have decided on law school yet. Plenty of people take the LSAT to find out.

{{signup}}

## How to approach the LSAT (the short version)

Whether or not you join the program, a few principles hold for almost everyone.

1. **Take a diagnostic first.** Take a full, timed practice test before you study anything. Your starting score tells you how much time you need.
2. **Give yourself enough runway.** Most people need a few months of consistent study, not a few weeks of cramming.
3. **Review beats volume.** Understanding why you got a question wrong (and why the right answer is right) matters more than how many questions you do.
4. **Simulate test day.** Do full timed sections in one sitting, under real conditions, well before your test date.
5. **Study with people.** Accountability is the most underrated prep tool. This is a big part of why mentoring works.

Always check the official test format and dates on [LSAC](https://www.lsac.org/), which runs the LSAT; the format has changed in recent years.

## Why USM runs this

USM's academic pillar exists because **chasing excellence is its own kind of seva**. Sikh students should be able to pursue law, medicine, and beyond without leaving their community or their identity at the door, and without paying thousands just to get started.

Next up: **MCAT and DAT prep**, built the same way. Join the list below to hear when they launch.

## Paying for the rest

The LSAT is one cost. If you are looking for help with tuition too, see our guide to [scholarships for Sikh students in the U.S.](/news/sikh-scholarships).
$cms$, null, $cms$/photos/prog-lsat-prep.jpg$cms$, $cms${"heading":"Get the next LSAT cohort announcement","body":"New cohorts and mentor sessions are announced to the list first."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$turban-job-interview$cms$, $cms$Wearing a Dastar to a Job Interview: Your Rights and Practical Tips$cms$, $cms$Wearing a Turban to a Job Interview: Sikh Rights and Tips$cms$, $cms$USM$cms$, $cms$Career Development$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$Should you change anything about your dastar, beard, or kara for an interview? What the law says about religious accommodation at work, and practical advice for the interview.$cms$, $cms$
It is one of the most common questions Sikh students ask as recruiting season starts: **Should I change anything about how I look for a job interview?**

The short answer is no. You do not have to choose between your dastar, your kes, or your kara and a career. This guide covers what the law says, what to do if something comes up, and practical advice for the interview itself.

*This is general information, not legal advice. If you think you have faced discrimination, talk to one of the organizations listed at the end.*

## What the law says

In the United States, **Title VII of the Civil Rights Act of 1964** prohibits employers with 15 or more employees from discriminating based on religion, and requires them to **reasonably accommodate** religious practices, including religious dress and grooming like a turban or unshorn hair, unless doing so would cause "undue hardship."

Two things are worth knowing:

- **The bar for "undue hardship" went up.** In *Groff v. DeJoy* (2023), the Supreme Court unanimously held that employers must show the burden of an accommodation is **substantial in the overall context of their business**, not just a minor cost. ([Supreme Court opinion](https://www.supremecourt.gov/opinions/22pdf/22-174_k536.pdf))
- **Discomfort is not a hardship.** The EEOC's guidance on the workplace rights of Sikhs says that claiming coworkers might be "upset" or "uncomfortable" seeing a turban is **not** undue hardship. ([EEOC guidance](https://www.eeoc.gov/fact-sheet/questions-and-answers-about-workplace-rights-muslims-arabs-south-asians-and-sikhs-under))

Many states add their own protections on top of federal law.

## Before the interview

- **Dress the way you would on your best day at work.** A neatly tied dastar in a color that goes with your outfit reads as polished, the same way a good tie or blazer does.
- **You do not need to disclose or explain your faith.** Your religion is not an interview topic unless you choose to bring it up.
- **If you need an accommodation for the interview itself**, such as a safety-gear question for a lab or site visit, it is fine to ask the recruiter ahead of time. Keep it simple and matter-of-fact.

{{signup}}

## During the interview

- **If someone asks about your dastar out of curiosity**, a short, confident answer works: what it is and what it means to you. Then steer back to why you are a great fit.
- **If a question crosses a line** (for example, whether you would "be willing to remove it"), you can say that it is part of your faith and that you are confident it will not affect your work, then move on. Write down what was asked, by whom, and when.
- **Lead with your work.** The strongest thing you can do is make your skills impossible to ignore.

## After you get the offer

- **Uniforms, PPE, and dress codes:** if a policy conflicts with your articles of faith, ask HR for a religious accommodation in writing. Employers accommodate this all the time, and many already have policies in place.
- **Security screenings and travel:** know your rights before you go. The Sikh Coalition and SALDEF both publish know-your-rights resources.

## A few things to keep in mind

1. **Your identity is a strength in the room.** People remember you. Make sure they remember your work too.
2. **Find the Sikhs already at the company.** Many large employers have Sikh employees or South Asian resource groups. Reach out. Most are happy to help.
3. **You are not the first.** Sikhs serve in courtrooms, operating rooms, the military, and C-suites wearing their dastars. The path exists because people walked it.

That is why USM builds spaces like [SYNC](/news/sync-sikh-sf-tech-week) and [13Hacks](/news/first-sikh-hackathon-13hacks): so you meet those professionals before your interview, not after.

## If something goes wrong

If you believe you were discriminated against during hiring or at work, these organizations help Sikhs specifically:

- [The Sikh Coalition](https://www.sikhcoalition.org/)
- [SALDEF](https://saldef.org/)

You can also file a charge with the [EEOC](https://www.eeoc.gov/). There are time limits for filing, so do not wait.
$cms$, null, $cms$/photos/pillar-professional.jpg$cms$, $cms${"heading":"Career advice from Sikh professionals","body":"Get mentorship opportunities and career events for Sikh students."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$first-hackathon-no-coding$cms$, $cms$How to Do Your First Hackathon With No Coding Experience$cms$, $cms$Your First Hackathon With No Coding Experience$cms$, $cms$USM$cms$, $cms$Hackathons$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$Non-CS major? You can still win. A practical guide to picking a role, finding a team, and pitching, with lessons from 13Hacks, where a first-place team credited the pitch, not the code.$cms$, $cms$
Most students who never go to a hackathon skip it for the same reason: *"I'm not technical enough."*

Here is the truth from [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks): **DevRamp**, one of the first-place teams, said conviction and clarity won the judges over, not the code. One of its members wrote afterward:

> If you're not technical, stop forcing yourself to code. Work on the pitch. Focus on the design. Map out the business model. Do what you're actually good at.

This guide walks through how to do exactly that.

## What actually happens at a hackathon

A hackathon is a short, intense event, usually 24 to 72 hours, where small teams build a working prototype of an idea and pitch it to judges. Most follow the same arc:

1. **Kickoff and tracks.** Organizers announce the challenges or "tracks" (for example, a venture track for startup ideas).
2. **Team formation.** If you do not have a team, this is where you find one.
3. **Building.** Workshops, mentor check-ins, and a lot of snacks.
4. **Demos and pitches.** Each team shows what they built and why it matters.

## The roles non-coders own

Every strong hackathon team needs more than engineers. Pick the role that matches your strengths:

- **Product lead.** Defines the problem, talks to "users" (other attendees, mentors), and decides what gets built first.
- **Designer.** Makes the screens, the flow, and the demo look real. Tools like Figma have free plans.
- **Business and market lead.** Who is the customer, who are the competitors, how would this make money?
- **Pitch lead.** Writes and delivers the story. Often the single biggest factor in how judges score.
- **Researcher.** Finds the data, the stats, and the real-world proof that the problem is worth solving.

At 13Hacks, the **Venture Track** winner, TruckMind, won by showing a deep understanding of a real industry problem (trucking safety compliance) and a clear plan to solve it.

{{signup}}

## Before the event

- **Pick one skill to lead with.** You do not need to do everything. Be the best pitch person or the best designer in the room.
- **Learn one no-code tool.** A prototyping tool, a website builder, or a slide deck with clickable screens can make an idea feel real.
- **Come with a problem, not just an idea.** "Small trucking companies manage compliance in spreadsheets" is more useful than "an app for trucks."

## During the event

1. **Find a team early.** Say what you are good at: "I'm not an engineer, but I'll own the pitch and the market research."
2. **Scope small.** One core feature that works beats five that do not.
3. **Talk to mentors.** They are there for you. Ask them to poke holes in your idea on day one, not the last hour.
4. **Start the pitch halfway through**, not at the end. It will shape what gets built.
5. **Sleep a little.** Seriously.

## The pitch

Judges usually have a few minutes per team. A simple structure works:

1. **The problem**, in one sentence, with a real example.
2. **Who has it**, and how big the group is.
3. **Your solution**, shown in a live or clickable demo.
4. **Why you**: what your team understands that others do not.
5. **What's next** if you kept building.

Know your market, your competitors, and your customer cold. That is what DevRamp said made the difference at 13Hacks.

Here is what a strong problem slide looks like. This one, from a 13Hacks pitch, makes the case in four numbers before the product even appears:

![A problem slide from a 13Hacks pitch titled "The $461 Billion Crisis," showing a 227K+ patient backlog, a 16–30 month wait for diagnosis, 90% of patients exceeding guidelines, and a $461B annual cost](/photos/13hacks-pitch-slide.jpg "A problem slide from a 13Hacks pitch: the problem, sized in numbers.")

## Why your first hackathon should be one where you belong

The hardest part of a first hackathon is walking into a room where you do not know anyone. That is why 13Hacks was **open to all majors with no coding experience required**, and why mentors were there from start to finish. Students formed teams, learned new skills, and pitched real projects alongside people who share their values.

Want to hear about the next 13Hacks? Join the list below.
$cms$, null, $cms$/photos/prog-hackathon.jpg$cms$, $cms${"heading":"Want to hear about the next 13Hacks?","body":"Join the list for news about future USM hackathons."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$salok-mahala-9-meaning$cms$, $cms$Salok Mahala 9: What Guru Tegh Bahadur Ji's Saloks Say to You in Your 20s$cms$, $cms$Salok Mahala 9 Meaning: Guru Tegh Bahadur Ji's Teachings$cms$, $cms$USM$cms$, $cms$Sikhi$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$The saloks of Guru Tegh Bahadur Ji near the end of Guru Granth Sahib Ji speak directly to fear, attachment, and courage. An introduction for young Sikhs, and how USM's youth-led series teaches them.$cms$, $cms$
Near the very end of Sri Guru Granth Sahib Ji are the **Saloks of the Ninth Guru, Guru Tegh Bahadur Ji**, commonly called **Salok Mahala 9**. Many Sikhs know them from the Bhog of a Sehaj or Akhand Paath, when they are read just before Mundavani.

They are short. They are also some of the most direct words in Gurbani about the things people in their late teens and twenties wrestle with most: **fear, attachment, what lasts, and where to find strength.**

This is an introduction, not a translation or a replacement for sitting with the Bani yourself, or learning from people who have studied it deeply.

## Who was Guru Tegh Bahadur Ji?

Guru Tegh Bahadur Ji was the ninth Sikh Guru. He is remembered as **Hind di Chadar**, the shield of India, for giving his life in **Delhi in 1675** to defend the freedom of others to practice their faith, people whose religion was not his own. Gurdwara Sis Ganj Sahib in Chandni Chowk marks the place of his shaheedi. The Sikh world marked the **350th anniversary** of his martyrdom in 2025.

His Bani appears in Guru Granth Sahib Ji across several raags, and his saloks are gathered near the end of the Guru Granth Sahib.

## The themes of Salok Mahala 9

### Everything you are attached to is temporary

Again and again, the saloks point out that the body, wealth, status, and even relationships do not last forever, and that clinging to them as if they will is the root of a lot of suffering. That is not a call to stop caring. It is an invitation to hold things with open hands, and to anchor yourself in what does not change: Naam.

### Fearlessness, both ways

One of the most quoted lines of the saloks describes the person of wisdom as one who **"frightens no one, and is afraid of no one"** (*bhai kahoo ko det neh, neh bhai maanat aan*).

Think about how much of college life runs on fear: fear of failing, of falling behind, of what people think, of the future. And think about how often fear makes people hurt others. The Guru's words describe a freedom from both. Given how Guru Tegh Bahadur Ji lived and gave his life, it is not an abstract idea.

{{signup}}

### Remember while there is time

The saloks carry an urgency: life passes quickly, so do not wait for "later" to remember Vaheguru. For students who keep telling themselves they will get serious about Sikhi after exams, after graduation, after the job, it is a direct message.

### Strength comes from the Guru

Some of the final saloks speak of feeling that one's strength is gone and seeking refuge, and of strength returning through the Guru's support. Many people find comfort in these lines during the hardest seasons of their lives.

## Why learn it from people your age?

USM's **Salok Mahala 9 Series** was built on a simple idea: the person teaching you should be someone who gets where you are.

Working with **Sikh Dharmsal**, USM trained **6 youth facilitators** to lead workshops on Guru Tegh Bahadur Ji's Salok Mahala 9. The sessions are built for students, with time to ask questions and talk about how these teachings apply to everyday life. The series is expanding to SSAs across the West Coast.

If you want to go deeper into Gurbani more broadly, start with USM's [Sikhi 101 guide](/guides/sikhi-101), or come to [Camp Kudrat](/news/camp-kudrat-recap), USM's annual Sikhi retreat.

![Kirtan with traditional string instruments and tabla at a USM Gurmat Sangeet program](/photos/prog-gurmat-sangeet.jpg "USM's Gurmat Sangeet course, now an official UC Davis offering.")

## How to start reading Salok Mahala 9

1. **Read a few saloks at a time**, not all at once. Pick one line to carry with you for the day.
2. **Use a reliable translation**, and when you can, learn the meaning of the original words. A lot of depth is lost in English.
3. **Listen to it in kirtan or katha.** Hearing Bani sung or explained brings it alive in a different way.
4. **Talk about it with someone.** That is what sangat is for, and what the Salok Mahala 9 Series is designed to give you.
$cms$, null, $cms$/photos/prog-salok-mahala-9.jpg$cms$, $cms${"heading":"Join the next Salok Mahala 9 cohort","body":"Workshops led by trained youth facilitators. Join the list to hear when the next series opens."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$sikh-in-college$cms$, $cms$Being Sikh in College: Finding Sangat, Handling Questions, and Staying Grounded$cms$, $cms$Being Sikh in College: Finding Community and Sangat$cms$, $cms$USM$cms$, $cms$Student Life$cms$, $cms$2026-09-24$cms$::timestamptz, $cms$For a lot of Sikh students, college is the first time Sikhi becomes a choice instead of a routine. A practical guide to finding community, answering questions about your identity, and not doing it alone.$cms$, $cms$
For a lot of Sikh students, college is the first time Sikhi becomes a **choice** instead of a routine. There is no one waking you up for nitnem, no weekly trip to the gurdwara with family, and a lot of new people who have never met a Sikh before.

That can feel isolating. It can also be the moment your Sikhi becomes truly your own. This guide is for the first-year student, the transfer, and anyone who has felt a little disconnected since starting school.

## Find your sangat in the first month

The single biggest thing you can do is find other Sikhs early, before the semester gets busy.

- **Look for your campus SSA.** Most larger campuses have a Sikh Student Association. [Find the SSA on your campus](/ssas) on USM's map of chapters.
- **No SSA? Start one.** It takes fewer people than you think. [USM will help you start an SSA](/start-an-ssa), with a coordinator and playbooks from chapters that have done it.
- **Find the nearest gurdwara.** Even going once a month for langar and sangat makes a difference.
- **Go to one bigger event.** Conferences and retreats connect you with Sikhs from other campuses. Read the [13th annual USM conference recap from USC, November 6–8](/news/west-coast-sikh-conference-2026).

## Answering questions about your identity

You will get questions about your dastar, your kara, your name, why you do not cut your hair. Most come from curiosity, not hostility.

- **Have a one-sentence answer ready.** "It's part of my faith. Sikhs keep our hair uncut as a gift from God, and the turban keeps it covered and reminds me of who I want to be." Short, confident, and yours.
- **You do not owe anyone a lecture.** Answer as much as you want to.
- **Use it as a bridge.** Some of the best friendships start with "What does that mean?"

If a question crosses into harassment, you do not have to handle it alone. Talk to your SSA, your university's bias-reporting office, or organizations like the Sikh Coalition. When a hate crime happened at SJSU, USM mobilized West Coast schools toward Sikh awareness trainings with UC and CSU administrators and university police, so chapters were not left to handle it alone.

{{signup}}

## Keeping your Sikhi when your schedule is chaos

- **Keep it small and daily.** Even one bani you do consistently beats an ambitious routine you drop by week three.
- **Attach it to something you already do**, like Japji Sahib on the walk to your first class, or Kirtan Sohila before sleep.
- **Find a study-and-simran buddy.** Accountability works for Sikhi the same way it works for the gym.
- **Go deeper once a year.** A retreat like [Camp Kudrat](/news/camp-kudrat-recap) can reset everything. One camper told us that after camp they started doing Kirtan Sohila before sleeping and were able to let go of their anxiety medication.

![A session at Camp Kudrat](/photos/prog-camp-kudrat.jpg "Camp Kudrat: phones away, sangat in.")

## When Sikhi feels far away

Plenty of students go through a stretch where they feel disconnected, questioning, or guilty for drifting. That is more common than anyone admits.

- **You are not alone in it.** Talk to someone a year or two ahead of you who has been through it.
- **Start with learning, not pressure.** USM's [Sikhi 101 guide](/guides/sikhi-101) and the youth-led [Salok Mahala 9 series](/news/salok-mahala-9-meaning) are good places to begin.
- **Stay close to sangat** even when you are not sure where you stand. Coming back is always easier when the door stayed open.

At USM we have seen students start tying a dastar, start keeping kes, and take Amrit, often after a season of feeling far away.

## Building your future without leaving your identity behind

College is also where careers start. You should not have to choose between ambition and identity:

- Build something at [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks) (no coding required).
- Get [free LSAT mentoring](/news/free-lsat-mentoring) if law is on your mind.
- Read what Sikh professionals say about [wearing a dastar to a job interview](/news/turban-job-interview).
- Look for [scholarships built for Sikh students](/news/sikh-scholarships).

## The bottom line

You do not have to figure out being Sikh in college by yourself. There are 40+ SSAs and more than 120 SSA board members across the country who have been exactly where you are. Find them early.
$cms$, null, $cms$/photos/pillar-sikhi.jpg$cms$, $cms${"heading":"You are not doing this alone","body":"Join the student list for events near your campus, retreats, and stories from Sikh students across the country."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$welcome-to-the-usm-blog$cms$, $cms$Welcome to the USM Blog$cms$, null, $cms$USM$cms$, $cms$Activism & News$cms$, $cms$2026-07-01$cms$::timestamptz, $cms$A new home for stories from across the movement: chapter wins, career journeys, and what Sikh students are building on campus.$cms$, null, array[$cms$United Sikh Movement supports Sikh Student Associations across North America, connecting chapters to funding, mentorship, programming, and each other.$cms$, $cms$This blog is where we share what is actually happening across that network: what chapters are building, where students are landing after graduation, and the work being done to make campuses better for Sikh students.$cms$, $cms$Expect posts on career development, hackathons and technical programs, guest speakers, student research, and advocacy. If your chapter has a story worth telling, reach out. We would rather publish your words than ours.$cms$]::text[], null, null, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$inter-ssa-conferences-2026$cms$, $cms$Three Coasts, 300+ Students: The Inter-SSA Conferences$cms$, null, $cms$USM$cms$, $cms$Activism & News$cms$, $cms$2026-05-15$cms$::timestamptz, $cms$Across three conferences, national and two regional, over 300 students and 23 speakers gathered to put every chapter in one room.$cms$, $cms$
This year USM ran three Inter-SSA Conferences: one national gathering in California and two regional events across the Midwest and East Coast.

Together they drew more than 300 attendees nationwide: 110 on the West Coast, 110 on the East Coast, and 80 across the Midwest, with 23 speakers sharing what they have learned in their careers, their communities, and their Sikhi.

{{signup}}

The point of putting every chapter in one room is simple: SSAs are stronger when they are not islands. Boards traded ideas, students found sangat beyond their own campus, and chapters left with relationships that outlast a single event.

Want to hear when the next conference or retreat opens? Join the list below, or [browse upcoming events](/events).
$cms$, null, null, $cms${"heading":"Hear about the next conference","body":"Join the USM email list to hear when the next conference or retreat opens. About once a month, no spam."}$cms$::jsonb, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;

insert into public.blog_posts (slug, title, seo_title, author, category, published_at, excerpt, markdown, body, cover_image_url, cta, faq, sources, internal_links, keywords, cluster, is_humans_of_usm, status, is_current)
values ($cms$camp-kudrat-recap$cms$, $cms$Camp Kudrat: Being Fully Sikh in a Room That Gets It$cms$, null, $cms$USM$cms$, null, $cms$2026-06-20$cms$::timestamptz, $cms$An immersive Sikhi retreat in nature: nitnem, kirtan, and sangat, and for many campers, the first time being fully Sikh among people who feel the same.$cms$, null, array[$cms$Camp Kudrat is an annual immersive Sikhi retreat in nature. Campers disconnect from daily life and reconnect with Gurmat through nitnem, kirtan, workshops, and sangat.$cms$, $cms$For many students it is the first time being fully Sikh in a room full of people who feel the same way, a kind of belonging that is hard to find on a busy campus.$cms$, $cms$One camper shared that after Camp Kudrat they began doing Kirtan Sohila before sleeping and were able to let go of their anxiety medication; when their parents saw the change, they too started walking the Sikh path. Stories like that are why the camp exists.$cms$]::text[], null, null, null, null, null, null, null, false, $cms$published$cms$, true)
on conflict (slug) do nothing;



-- Homepage hero caption (src/app/(site)/page.tsx, first photo)

insert into public.announcements (slug, title, placement, audience, published, is_current)
values ($cms$home-hero-caption$cms$, $cms$13Hacks · Jan 2027$cms$, $cms$home_hero_caption$cms$, $cms$public$cms$, true, true)
on conflict (slug) do nothing;

-- END GENERATED SEED
