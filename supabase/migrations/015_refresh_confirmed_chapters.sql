-- 015 · Refresh step 2: confirmed 2025-26 chapters + "40+ SSAs" label.
--
-- Source of truth: the Notion Chapters/SSAs database, Currency = Current
-- (24 chapters, 2025-26 network form). Nothing is deleted.
--
-- Deviation from the original plan (pending director approval): the plan said to set
-- is_current=false on every other row. Chapter pages look rows up with
-- is_current=true (src/lib/content.ts getChapterBySlug), so that would take
-- those chapters' subdomain pages offline, breaking "preserve SSA subdomain
-- routing". Instead, the 24 confirmed chapters are marked
-- network_status='active', and the map / chapter band filter on that. The
-- other rows keep their pages and stay network_status='unknown'.

begin;

-- 1. Add the four Current chapters that have no row yet, using the roster data
--    already shipped in src/lib/ssa-fallback.ts (city-level coordinates).
insert into ssas (slug, name, school, city, state, latitude, longitude, instagram_handle, status, is_current, network_status)
select v.slug, v.name, v.school, v.city, v.state, v.lat, v.lng, v.ig, 'unclaimed', true, 'active'
from (values
  ('deanza',    'SSA De Anza',        'De Anza College',                        'Cupertino',  'CA', 37.3194, -122.0445, 'ssa_deanza'),
  ('csusm',     'CSUSM SSA',          'California State University San Marcos', 'San Marcos', 'CA', 33.1284, -117.1592, 'csusm_ssa'),
  ('princeton', 'Sikhs of Princeton', 'Princeton University',                   'Princeton',  'NJ', 40.3431,  -74.6551, 'sikhsofprinceton'),
  ('cmu',       'CMU SSA',            'Carnegie Mellon University',             'Pittsburgh', 'PA', 40.4433,  -79.9436, 'ssa.cmu')
) as v(slug, name, school, city, state, lat, lng, ig)
where not exists (select 1 from ssas s where s.slug = v.slug);

-- 2. Exactly the 24 Notion-Current chapters are 'active'; everything else that
--    was 'active' (none today) goes back to 'unknown'. is_current is untouched.
update ssas set network_status = 'active', is_current = true
where slug in (
  -- West Coast (14)
  'csufullerton', 'csulb', 'csusm', 'stanstate', 'deanza', 'sjsu', 'santaclara',
  'berkeley', 'ucdavis', 'ucr', 'ucsb', 'ucsc', 'usf', 'usc',
  -- East Coast (7)
  'cmu', 'columbia', 'cornell', 'njit', 'princeton', 'rutgers-nb', 'umd',
  -- Midwest (2)
  'purdue', 'uiuc',
  -- Texas (1)
  'ut-dallas'
);

update ssas set network_status = 'unknown'
where network_status = 'active'
  and slug not in (
    'csufullerton', 'csulb', 'csusm', 'stanstate', 'deanza', 'sjsu', 'santaclara',
    'berkeley', 'ucdavis', 'ucr', 'ucsb', 'ucsc', 'usf', 'usc',
    'cmu', 'columbia', 'cornell', 'njit', 'princeton', 'rutgers-nb', 'umd',
    'purdue', 'uiuc', 'ut-dallas'
  );

-- 3. Sitewide count label.
update site_settings set value = '"40+ SSAs"'::jsonb, updated_at = now()
where key = 'chapter_count_label';

commit;

-- Check after applying:
--   select count(*) from ssas where network_status = 'active';   -- expect 24
--   select value from site_settings where key = 'chapter_count_label';  -- "40+ SSAs"
