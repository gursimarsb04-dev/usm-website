-- ============================================================
-- USM Platform: reconciled seed for PRODUCTION (review before running)
-- ============================================================
-- Use this instead of supabase/seed.sql against the live database.
-- seed.sql was written for an empty database: its Notion slugs do not match
-- the 82 chapters already in production, so it would create ~49 duplicate
-- chapters with no map pins, and its `status` values would mark 24 chapters
-- as "claimed" (status = 'live') and hide others (status = 'inactive').
--
-- What this file does:
--   * Chapters: matches each Notion chapter to the existing production slug.
--     Updates year + network_status only. Never touches status, name,
--     instagram_handle, city, coordinates or board members, which were
--     researched and verified for the public chapter pages.
--   * Leaves is_current alone (migration 012 defaults it to true), so the
--     public directory keeps showing all 82 chapters. See "Decisions" below.
--   * Does not insert chapters missing from production (see list below).
--   * Events: remapped to production slugs. Past ones are not current.
--     The three upcoming 2027 events are seeded as PENDING so nothing new
--     goes public until a director approves it in /portal.
--   * Page sections / programs / team: seeded UNPUBLISHED (published = false).
--     Several are internal grant drafts. No public page reads these tables
--     yet, but the anon API can, and published rows would be served.
--   * No EXAMPLE rows (grants, tasks, announcements, FAQs, help requests,
--     content changes, email segments, AI helpers).
--   * No student names, emails, phones, donors, grants or tasks.
--
-- Requires migrations 001 to 014. Idempotent: safe to run twice.
-- ============================================================

begin;

-- ── Chapters: Notion "Current" (2026-27) → network_status active ──
update public.ssas s set year = v.year, network_status = v.network_status
from (values
  ('rutgers-nb',   '2026-27', 'active'),
  ('purdue',       '2026-27', 'active'),
  ('sjsu',         '2026-27', 'active'),
  ('uiuc',         '2026-27', 'active'),
  ('santaclara',   '2026-27', 'active'),
  ('umd',          '2026-27', 'active'),
  ('njit',         '2026-27', 'active'),
  ('stanstate',    '2026-27', 'active'),
  ('csulb',        '2026-27', 'active'),
  ('columbia',     '2026-27', 'active'),
  ('cornell',      '2026-27', 'active'),
  ('ucr',          '2026-27', 'active'),
  ('usc',          '2026-27', 'active'),
  ('ut-dallas',    '2026-27', 'active'),
  ('csufullerton', '2026-27', 'active'),
  ('usf',          '2026-27', 'active'),
  ('ucsc',         '2026-27', 'active'),
  ('ucsb',         '2026-27', 'active'),
  ('berkeley',     '2026-27', 'active'),
  ('ucdavis',      '2026-27', 'active')
) as v(slug, year, network_status)
where s.slug = v.slug;

-- ── Chapters: Notion "Outdated" → year of last Notion update, status unknown ──
-- Notion "Outdated" means the Notion row is old, not that the chapter closed,
-- so these are marked 'unknown' rather than 'inactive'.
update public.ssas s set year = v.year, network_status = 'unknown'
from (values
  ('ucmerced',      '2024-25'),
  ('csun',          '2024-25'),
  ('fresno-gurbani','2024-25'),
  ('uci',           '2024-25'),
  ('ut-austin',     '2023-24'),
  ('st-johns',      '2024-25'),
  ('occ',           '2024-25'),
  ('csueastbay',    '2024-25'),
  ('gmu',           '2022'),
  ('sacstate',      '2024-25'),
  ('csusb',         '2023-24'),
  ('uw-seattle',    '2024-25'),
  ('iu-bloomington','2022'),
  ('stony-brook',   '2022'),
  ('ucla',          '2024-25'),
  ('sfsu',          '2024-25'),
  ('ucsd',          '2024-25'),
  ('calpolypomona', '2024-25'),
  ('harvard',       '2023-24'),
  ('vcu',           '2022')
) as v(slug, year)
where s.slug = v.slug;

-- ── Chapter page content rows (socials from the verified production handle) ──
-- leaders stays empty; never seed student names.
insert into public.chapter_page_content (ssa_id, about, join_url, socials, leaders, year, is_current)
select s.id, null, null,
  jsonb_strip_nulls(jsonb_build_object('instagram', nullif(s.instagram_handle, ''))),
  '[]'::jsonb, s.year, true
from public.ssas s
where s.network_status = 'active'
on conflict (ssa_id) do nothing;

-- ── Events ──
-- Past events: approved but is_current = false (archive only).
-- Upcoming 2027 events: PENDING until a director approves them.
-- Times are noon UTC placeholders from Notion dates; descriptions omitted.
insert into public.events (title, starts_at, ends_at, location, registration_url, description, type, status, ssa_id, year, is_current)
select v.title, v.starts_at::timestamptz, v.ends_at::timestamptz, v.location, null, null, v.type, v.status, s.id, v.year, v.is_current
from (values
  ('Ajeet Cup (Moot Court) 2027', '2027-04-10T12:00:00Z', '2027-04-11T12:00:00Z', null, 'Prof Dev', 'pending', null, '2027', true),
  ('Sikh Ivy League Conference (SILC) 2027', '2027-04-17T12:00:00Z', null, null, 'SSA Collective', 'pending', null, '2027', true),
  ('13Hacks 2027', '2027-01-22T12:00:00Z', '2027-01-24T12:00:00Z', 'Krutch Theater, Clark Kerr Campus, UC Berkeley', 'Prof Dev', 'pending', 'berkeley', '2027', true),
  ('13Hacks 2026 (Hackathon)', '2026-01-23T12:00:00Z', '2026-01-25T12:00:00Z', 'UC Berkeley', 'Prof Dev', 'approved', 'berkeley', '2026', false),
  ('Indiana Conference (Midwest)', '2025-11-15T12:00:00Z', null, 'Purdue', 'SSA Collective', 'approved', 'purdue', '2025', false),
  ('Inter-SSA Sports Day / Beach Day', '2025-10-25T12:00:00Z', null, 'SoCal', 'Inter-SSA', 'approved', null, '2025', false),
  ('Leadership Retreat (Fall 2025)', '2025-09-05T12:00:00Z', '2025-09-07T12:00:00Z', 'Groveland', 'SSA Collective', 'approved', null, '2025', false),
  ('Salok M9 Workshops (UC Davis)', '2025-10-04T12:00:00Z', '2025-10-05T12:00:00Z', 'UC Davis', 'Sikhi Dev', 'approved', 'ucdavis', '2025', false),
  ('USM Annual Conference 2026: Jugo Jug Atal', '2026-11-06T12:00:00Z', '2026-11-08T12:00:00Z', 'USC', 'SSA Collective', 'approved', 'usc', '2026', false),
  ('Khalra Event', '2025-09-19T12:00:00Z', null, 'NJ - Rutgers', 'SSA Collective', 'approved', 'rutgers-nb', '2025', false),
  ('Capitol lobbying day', '2026-06-30T12:00:00Z', null, 'Sacramento', 'Advocacy', 'approved', null, '2026', false),
  ('Sikh Awareness Week 2026', '2026-11-16T12:00:00Z', '2026-11-21T12:00:00Z', null, 'SSA Collective', 'approved', null, '2026', false),
  ('Sikh Success Panel (UTD)', '2026-02-28T12:00:00Z', null, 'UT Dallas', 'Prof Dev', 'approved', 'ut-dallas', '2026', false),
  ('Joint Conference (Santa Cruz)', '2025-11-06T12:00:00Z', '2025-11-09T12:00:00Z', 'Santa Cruz', 'Inter-SSA', 'approved', 'ucsc', '2025', false),
  ('Snap Response Homeless Seva', '2025-12-14T12:00:00Z', null, null, 'SSA Collective', 'approved', null, '2025', false)
) as v(title, starts_at, ends_at, location, type, status, chapter_slug, year, is_current)
left join public.ssas s on s.slug = v.chapter_slug
where not exists (
  select 1 from public.events e where e.title = v.title and e.starts_at = v.starts_at::timestamptz
);

-- ── Page sections: internal source copy, UNPUBLISHED ──
-- Kept as raw material for the team. Some contain em dashes and grant-draft
-- wording; rewrite before publishing anything here.
insert into public.page_sections (slug, page_path, heading, body, sort_order, published, is_example, year, is_current) values
  ('mission-master-narrative', '/', 'Mission (master narrative version)', 'A structured ecosystem for Sikh youth—developing purpose, capacity, and knowledge through mentorship, unparalleled access to opportunities, and transformative exposure. We empower Sikh students and young professionals through values-driven leadership development, mentorship, skill-building, and community engagement. By cultivating purpose, deepening spiritual knowledge, developing core competencies, and forging powerful networks, we aim to spark a movement of youth changemakers.', 10, false, false, '2026', true),
  ('mission-bylaws-2020', '/', 'Mission (bylaws version)', 'United Sikh Movement (USM) strives to strengthen the Sikh community by building a structural foundation, providing a variety of resources and presenting networking opportunities for Sikh Students Associations. USM grounds its projects and structures in four principles centered around Simran (Spirituality), Seva (Philanthropy), Sangat (Community), and Academics. USM also unites Sikh youth through comprehensive community building, philanthropy, and political organization. Furthermore, USM provides students opportunities to engage critically on issues pertaining to Sikhism to incubate and inspire the present and future Sangat members and leaders.', 11, false, false, '2020', false),
  ('principles', '/', 'Principles', 'Simran (Spirituality), Seva (Philanthropy), Sangat (Community), and Academics', 20, false, false, null, true),
  ('about-org-overview-h-b-fuller-draft', '/about', 'Org overview (H.B. Fuller draft)', 'United Sikh Movement (USM) is a national nonprofit founded in 2014 and incorporated in 2019, building a structured ecosystem for Sikh youth and young professionals across the United States. USM operates through three interconnected branches: the SSA Collective, which supports and coordinates a network of 43 SSAs reaching an estimated 2,500+ students nationwide; Professional Development, which creates pathways for Sikh youth to enter and lead in professional spaces through conferences, case competitions, and hackathons; and Sikhi Development, which strengthens the identity foundation that underlies effective leadership.', 10, false, false, '2026', true),
  ('about-fiscal-sponsorship-for-ssas', '/about', 'Fiscal sponsorship for SSAs', 'United Sikh Movement (USM) supports Sikh Student Associations (SSAs) across the country with fundraising strategy, fiscal sponsorship, paperwork, and institutional navigation. You may use USM''s EIN for fundraising, donations, corporate partnerships, and grant-related activities at any time; simply coordinate with your designated SSA Coordinator.', 14, false, false, '2026', true),
  ('impact-13hacks-spring-2026-impact-stats', '/impact', '13Hacks Spring 2026 impact stats', 'During its Spring 2026 cohort, 100 participants from 9 states connected with 26 mentors from 20+ companies, including NVIDIA, Amazon, and Neuralink. Sixty-three percent of participants were first-time hackathon attendees and 55 percent traveled from out of state. Ninety-four percent rated the experience good or excellent, 87.5 percent left with a mentor connection, and three student teams are now pursuing their hackathon projects as startups. (Also: 80.6 percent of 13Hacks participants reported a tangible opportunity.)', 12, false, false, '2026', true),
  ('impact-ssa-network-growth-and-event-attendance-growth', '/impact', 'SSA network growth and event attendance growth', 'SSA collective has grown significantly over the past two years, expanding from 20 SSAs primarily located in California to 43 SSAs today across California, Indiana and the Tri-State area. USM''s overall event attendance has grown annually, from 385 attendees in 2024, to 1,032 attendees last year and 1,736 attendees this year. The total reach of USM and SSA programming now exceeds 3,000 students and young professionals.', 13, false, false, '2026', true),
  ('impact-event-reach-fall-2025-spring-2026', '/impact', 'Event reach Fall 2025 + Spring 2026', 'USM Events sheet totals: Fall 2025 attendance 1,306; Spring 2026 attendance 472; combined 1,778. 13Hacks 2026: 91 attendees, 65 hackers, 26 mentors, half from out of state. Sikh Awareness Week 2025: 535 attendees across 10 SSAs.', 14, false, false, '2026', true),
  ('impact-dvn-campaign-track-record', '/impact', 'DVN campaign track record', 'USM has placed in the top three for the last five DVN campaigns.', 16, false, false, '2026', true),
  ('impact-leaders-trained', '/impact', 'Leaders trained', '120+ leaders trained across the nation.', 18, false, false, '2026', true)
on conflict (slug) do nothing;

-- ── Programs: UNPUBLISHED (summaries are truncated source text) ──
insert into public.programs_content (slug, title, summary, body, sort_order, published, is_example, year, is_current) values
  ('ssa-collective', 'SSA Collective', null, 'SSA Collective strengthens and sustains Sikh collegiate communities by providing national infrastructure, mentorship, leadership development, and organizational support for Sikh Student Associations across the United States. Through chapter advising, leadership training, professional development opportunities, resource-sharing, and intercollegiate collaboration, the program equips Sikh students to build sustainable campus organizations and grow as values-driven leaders.', 10, false, false, '2026', true),
  ('fateh-professional-development', 'Fateh Professional Development', null, 'The Professional Development Program equips Sikh students and young professionals with the mentorship, exposure, skills, and networks needed to thrive in competitive career fields while remaining grounded in Sikh values. Through conferences, hackathons, case competitions, mock trials, alumni panels, mentorship opportunities, and a national Sikh professional networking platform, the program connects students to industry leaders and hands-on learning experiences.', 12, false, false, '2026', true),
  ('13hacks', '13Hacks', null, '13Hacks is a Hackathon determined to equip Sikh students with the skills, network, and mindset to become innovators, changemakers & leaders across industries with discerning intellect. Our community has the talent; what''s missing is the ecosystem. There is no ecosystem for Sikh students to gain the exposure that helps them dream bigger. 13Hacks exists to bridge that gap. It connects Sikh students with the mentors, skills, and networks that accelerate their professional growth.', 13, false, false, '2026', true),
  ('leadership-retreat', 'Leadership Retreat', null, 'Leadership Retreat is the one time each year that SSA leaders from across the region are in the same space for a full weekend. It''s the place where SSA leaders leave with institutional knowledge, real relationships, and a shared sense of purpose. Attendees leave with: institutional knowledge, lifelong connections, new ideas in motion, grounded purpose.', 14, false, false, '2026', true),
  ('safal-summit', 'Safal Summit', null, 'USM''s Summit supports underrepresented and first-generation students access mentorship, professional networks, and career opportunities that are often out of reach. Through industry-focused workshops, skill-building sessions, and networking opportunities, students gain practical tools for career success. The conference supports over 100 students annually, primarily from New York and New Jersey, connecting them with mentors and professionals who provide ongoing guidance. Summit is hosted in NYC.', 15, false, false, '2026', true)
on conflict (slug) do nothing;

-- ── Team: staff already named on the public About page; UNPUBLISHED here ──
insert into public.team_members (slug, name, title_role, bio, sort_order, published, is_example, year, is_current) values
  ('harsimran-kaur', 'Harsimran Kaur', 'Executive Director', null, 10, false, false, '2026', true)
on conflict (slug) do nothing;

commit;

-- ============================================================
-- Decisions left for Gursimar (not applied by this file)
-- ============================================================
-- 1. Hide chapters? Notion only lists 40 of the 82 production chapters.
--    The other 42 keep is_current = true and stay in the public directory.
--    To show only Notion-tracked chapters, set is_current = false for slugs
--    not updated above. Not done: it would remove Brown, Yale, Stanford,
--    NYU, Michigan, etc. from the public site.
-- 2. UCLA: Notion marks it inactive/outdated (2024-25). Left visible with
--    network_status 'unknown'. Confirm before hiding.
-- 3. Carnegie Mellon: Notion has a separate "CMU SSA" (@ssa.cmu, city wrongly
--    "Las Vegas, NV"). Production has one combined chapter "Carnegie Mellon
--    University & University of Pittsburgh" (@pittsburgh_ssa). Not merged or
--    added. Confirm whether CMU has its own SSA now.
-- 4. Notion chapters missing from production (not inserted, no coordinates):
--    Current: Princeton, CSU San Marcos, De Anza College.
--    Outdated: Chapman, Texas Tech, Georgia, Boston University, Penn State,
--    Las Positas.
-- 5. Instagram handle conflicts (production kept):
--    NJIT njitsikhs vs Notion njitssa; UC Riverside ssa_ucr vs SSAUCR;
--    UC Davis ssaucd vs ssaucdavis; USF ssa.usfca vs Notion Sfsu_ssa (wrong).
-- 6. Data errors in seed.sql fixed by skipping them here: CMU city,
--    UT Austin name "Texas SSA (or UT SSA but UT is trademarked for IG)",
--    Columbia name "columbia", USF Instagram.
-- 7. Dropped from page_sections (outdated or grant-specific): bylaws-era
--    company descriptions, origin story, OpenAI 2025 answer, LSAT reach,
--    historic attendance, partners list (RTF draft). Still in seed.sql.
--    Note that impact numbers disagree across sources (32 vs 40 vs 43 SSAs).
-- ============================================================
