-- ============================================================
-- USM Platform — seed data (public / safe for a potentially public repo)
-- ============================================================
-- Sources (prefer *_current.json when present):
--   chapters: chapters.json
--   events:   events.json
--   programs: programs_and_content.json
--
-- Requires migrations 001–012 (012 adds year + is_current).
--
-- PUBLIC content: Current records only on the public site (is_current = true).
-- Inactive/outdated chapters are seeded with is_current = false so they can
-- remain in the DB without showing publicly.
--
-- Event descriptions are internal → description NULL.
-- No phones, personal emails, addresses, or donor data.
-- Chapter counts in copy normalized to 40+.
--
-- EXAMPLE ops rows marked -- EXAMPLE / is_example = true.
-- Real grants/tasks: scripts/import-internal.ts + data/internal/ (gitignored).
--
-- NOTE: When chapters_current.json / events_current.json /
-- programs_and_content_current.json land with year+currency fields, re-run
-- this seed generator and re-apply seed.sql.
-- ============================================================

-- ── Chapters ──
insert into public.ssas (slug, name, school, city, state, instagram_handle, description, website, board_members, status, year, is_current) values
  ('rutgers-university-new-brunswick', 'Rutgers Sikh Student Association', 'Rutgers University - New Brunswick', 'New Brunswick', 'NJ', 'rutgerssikh', null, null, '[{"name": "Darshbir Singh Saini", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('purdue-university', 'Purdue University Sikh Student Association', 'Purdue University', 'West Lafayette', 'IN', 'Ssa.purdue', null, null, '[{"name": "Arshmeet Sodhi", "role": "Service and Education Chair"}]'::jsonb, 'live', '2026-27 tab', true),
  ('uc-merced', 'Sikh Student Association', 'UC Merced', 'Merced', 'CA', 'ssaucm', null, null, '[{"name": "Abhayjit Singh", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('california-state-university-of-northridge', 'CSUN Sikh Student Association', 'California State University of Northridge', 'Northridge', 'CA', 'Csun_ssa', null, null, '[{"name": "Manpreet kaur", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('san-jose-state-university', 'Sikh Student Association at SJSU', 'San Jose State University', 'San Jose', null, 'ssasjsu', null, null, '[{"name": "Manjeet Singh", "role": "seva Coordinator"}]'::jsonb, 'live', '2026-27 tab', true),
  ('california-state-university-fresno', 'Fresno State Gurbani Club', 'California State University Fresno', 'Fresno', 'CA', 'Fresnostate_gurbani_club', null, null, '[{"name": "Jasmeet Singh", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('university-of-illinois-at-urbana-champaign', 'UIUC SSA', 'University of Illinois at Urbana Champaign', 'Urbana', 'IL', 'uiuc_ssa', null, null, '[{"name": "Japjeev Kaur", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('uc-irvine', 'SSA UCI', 'UC Irvine', 'Irvine', 'CA', 'Ssa.ucirvine', null, null, '[{"name": "Varleen Kaur", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('santa-clara-university', 'Santa Clara University Sikhs', 'Santa Clara University', 'Santa Clara', 'CA', 'scusikhs', null, null, '[{"name": "Tejbir Sandhu", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('university-of-maryland', 'University of Maryland Sikh Student Association', 'University of Maryland', 'College Park', 'MD', 'Umdssa', null, null, '[{"name": "Navtej Singh Mann", "role": "Treasurer"}]'::jsonb, 'live', '2026-27 tab', true),
  ('carnegie-mellon-university', 'CMU SSA', 'Carnegie Mellon University', 'Las Vegas', 'NV', 'ssa.cmu', null, null, '[{"name": "Asees Kaur Chadha", "role": "Co-President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('chapman-university', 'Sikh Student Association', 'Chapman University', 'Orange', 'CA', 'chapman.ssa', null, null, '[{"name": "Kiranjot Atwal", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('university-of-texas-at-austin', 'Texas SSA (or UT SSA but UT is trademarked for IG)', 'University of Texas at Austin', 'Austin', 'TX', 'texas_ssa', null, null, '[{"name": "Harry Singh Kang", "role": "President"}]'::jsonb, 'inactive', '2023-24', false),
  ('new-jersey-institute-of-technology', 'NJITSSA', 'New Jersey Institute of Technology', 'Newark', 'NJ', 'njitssa', null, null, '[{"name": "Divneel Singh", "role": "VP"}]'::jsonb, 'live', '2026-27 tab', true),
  ('csu-stanislaus', 'Stan State SSA', 'CSU Stanislaus', 'Turlock', 'CA', 'Stanstatessa', null, null, '[{"name": "Rajveer Kaur", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('st-johns-university', 'SJU Avaaz', 'St. John''s University', 'Queens', 'NY', 'sjuavaaz', null, null, '[{"name": "Ekjot Jaswal", "role": "Secretary"}]'::jsonb, 'inactive', '2024-25', false),
  ('princeton-university', 'Sikhs of Princeton', 'Princeton University', 'Princeton', 'NJ', 'sikhsofprinceton', null, null, '[{"name": "Ranveer Singh", "role": "Co-President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('csu-long-beach', 'CSULB SSA', 'CSU Long Beach', 'Long Beach', 'CA', 'ssa_csulb', null, null, '[{"name": "Taranjot Kaur", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('csu-san-marcos', 'CSUSM SSA', 'CSU San Marcos', 'San Marcos', 'CA', 'CSUSM_SSA', null, null, '[{"name": "Navkiran kaler", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('columbia-university', 'columbia', 'Columbia University', 'New York', 'NY', 'columbiasikhs', null, null, '[{"name": "Jasminder Kohli", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('cornell-university', 'Cornell Sikh Student Association', 'Cornell University', 'Ithaca', 'NY', 'cornellsikhs', null, null, '[{"name": "Avneet Mehr", "role": "Senior Advisor, Former President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('uc-riverside', 'UC Riverside SSA', 'UC Riverside', 'Riverside', 'CA', 'SSAUCR', null, null, '[{"name": "Achint Kaur", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('texas-tech-university', 'Texas Tech Sikh Student Association', 'Texas Tech University', 'Lubbock', 'TX', 'texastechsikhs', null, null, '[{"name": "Gursneh Kaur", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('de-anza-college', 'Sikh Student Association - De Anza', 'De Anza College', 'Cupertino', 'CA', 'ssa_deanza', null, null, '[{"name": "Harshdeep Singh", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('orange-coast-college', 'OCC SSA', 'Orange Coast College', 'Costa Mesa', 'CA', 'Occ.ssa', null, null, '[{"name": "Manjeet Singh", "role": "Treasurer"}]'::jsonb, 'inactive', '2024-25', false),
  ('csu-east-bay', 'Sikh Student Association East Bay', 'CSU East Bay', 'Hayward', 'CA', 'ssa.eastbay', null, null, '[{"name": "Navdeep Kaur", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('george-mason-university', 'GMU Sikh Student Association', 'George Mason University', null, null, 'gmu_ssa', null, null, '[]'::jsonb, 'inactive', '2022', false),
  ('sacramento-state', 'Sac state Sikh student association', 'Sacramento State', 'Sacramento', null, null, null, null, '[{"name": "Kamalpreet kaur", "role": "Vice president"}]'::jsonb, 'inactive', '2024-25', false),
  ('university-of-southern-california', 'USC Sikh Student Association', 'University of Southern California', 'Los Angeles', 'CA', 'uscsikhs', null, null, '[{"name": "Gagneet Sidhu", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('ut-dallas', 'Sikh Student Association of UTDallas', 'UT Dallas', 'Richardson', 'TX', 'utd.ssa', null, null, '[{"name": "Sehaj Kaur Bal", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('california-state-univesity-san-bernardino', 'Sikh Student Association at CSUSB', 'California State Univesity San Bernardino', 'San Bernardino', 'CA', 'csusbssa', null, null, '[{"name": "Kabir Suri", "role": "President"}]'::jsonb, 'inactive', '2023-24', false),
  ('university-of-georgia', 'UGA sikh student association', 'University of Georgia', 'Athens', null, 'Uga_ssa', null, null, '[{"name": "Amrinder Jakhar", "role": "President"}]'::jsonb, 'inactive', '2023-24', false),
  ('boston-university', 'Sikh Association at Boston University (SABU)', 'Boston University', 'Boston', 'MA', 'sikhassociationbu', null, null, '[{"name": "Sukhneet Kaur Bhogal", "role": "President"}]'::jsonb, 'inactive', '2023-24', false),
  ('csu-fullerton', 'CSUF SSA', 'CSU Fullerton', 'Fullerton', 'CA', 'csufssa', null, null, '[{"name": "Sehaj Dhaliwal", "role": "Co president"}]'::jsonb, 'live', '2026-27 tab', true),
  ('university-of-washington', 'UW Sikh Student Association', 'University of Washington', 'Seattle', 'WA', 'ssa_uw', null, null, '[{"name": "Jasjot Kaur Sanghera", "role": "Facilitator"}]'::jsonb, 'inactive', '2024-25', false),
  ('university-of-san-francisco', 'Sikh Student Association', 'University of San Francisco', 'San Francisco', null, 'Sfsu_ssa', null, null, '[{"name": "Navneet Kaur", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('indiana-university', 'Sikh Student Association', 'Indiana University', null, null, 'ssa.iu', null, null, '[]'::jsonb, 'inactive', '2022', false),
  ('penn-state-university', 'PSU SSA', 'Penn State University', null, null, 'psu_ssa', null, null, '[]'::jsonb, 'inactive', '2022', false),
  ('stony-brook-university', 'Stony Brook Sikhs', 'Stony Brook University', null, null, 'stonybrookssa', null, null, '[]'::jsonb, 'inactive', '2022', false),
  ('uc-santa-cruz', 'Sikh Student Association', 'UC Santa Cruz', 'Santa Cruz', 'CA', 'ucsc_ssa', null, null, '[{"name": "Japleen Dang", "role": "President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('ucla', 'UCLA SSA', 'UCLA', 'Los Angeles', 'CA', 'ucla_ssa', null, null, '[{"name": "Aagya Kaur", "role": "Co-President"}]'::jsonb, 'inactive', '2024-25', false),
  ('uc-santa-barbara', 'UCSB Sikh Student Association', 'UC Santa Barbara', 'Santa Barbara', 'CA', 'Ucsbssa', null, null, '[{"name": "Abhayjeet Dhoot", "role": "Co President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('san-francisco-state-university', 'Sikh Students Association (SSA)', 'San Francisco State University', 'San Francisco', 'CA', 'sfsu_ssa', null, null, '[{"name": "Bhupinder Singh", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('las-positas-college', 'Sikh Student Association', 'Las Positas College', 'Livermore', 'CA', 'ssa.lpc', null, null, '[{"name": "Tanisha Kaur", "role": "President/Founder"}]'::jsonb, 'inactive', '2023-24', false),
  ('uc-berkeley', 'Berkeley Sikh Student Association', 'UC Berkeley', 'Berkeley', 'CA', 'ucbssa', null, null, '[{"name": "Gurneet Kaur", "role": "Co-President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('uc-san-diego', 'UCSD Sikh Student Association', 'UC San Diego', 'La Jolla', 'CA', 'ssa_ucsd', null, null, '[{"name": "Harman Behniwal", "role": "Co- President"}]'::jsonb, 'inactive', '2024-25', false),
  ('uc-davis', 'SSA UC Davis', 'UC Davis', 'Davis', 'CA', 'ssaucdavis', null, null, '[{"name": "Samreen Kaur", "role": "Co-President"}]'::jsonb, 'live', '2026-27 tab', true),
  ('cal-poly-pomona', 'CPP Sikh Student Association', 'Cal Poly Pomona', 'Pomona', 'CA', 'CPPSSA', null, null, '[{"name": "Khushmeen Kaur", "role": "President"}]'::jsonb, 'inactive', '2024-25', false),
  ('harvard-college', 'Sikhs and Companions of Harvard (SACH)', 'Harvard College', 'Cambridge', 'MA', 'harvardsikhs', null, null, '[{"name": "Jasdeep Gurm", "role": "Vice-President"}]'::jsonb, 'inactive', '2023-24', false),
  ('virginia-commonwealth-university', 'Sikh Student Association of Virginia Commonwealth University', 'Virginia Commonwealth University', null, null, 'ssa_vcu', null, null, '[]'::jsonb, 'inactive', '2022', false)
on conflict (slug) do update set
  name = excluded.name,
  school = excluded.school,
  city = excluded.city,
  state = excluded.state,
  instagram_handle = excluded.instagram_handle,
  board_members = excluded.board_members,
  status = excluded.status,
  year = excluded.year,
  is_current = excluded.is_current;

-- Chapter landing extras for current chapters
insert into public.chapter_page_content (ssa_id, about, join_url, socials, leaders, year, is_current)
select s.id, null, null,
  jsonb_strip_nulls(jsonb_build_object('instagram', nullif(s.instagram_handle, ''))),
  coalesce(s.board_members, '[]'::jsonb), s.year, s.is_current
from public.ssas s
where s.slug in ('rutgers-university-new-brunswick', 'purdue-university', 'uc-merced', 'california-state-university-of-northridge', 'san-jose-state-university', 'california-state-university-fresno', 'university-of-illinois-at-urbana-champaign', 'uc-irvine', 'santa-clara-university', 'university-of-maryland', 'carnegie-mellon-university', 'chapman-university', 'university-of-texas-at-austin', 'new-jersey-institute-of-technology', 'csu-stanislaus', 'st-johns-university', 'princeton-university', 'csu-long-beach', 'csu-san-marcos', 'columbia-university', 'cornell-university', 'uc-riverside', 'texas-tech-university', 'de-anza-college', 'orange-coast-college', 'csu-east-bay', 'george-mason-university', 'sacramento-state', 'university-of-southern-california', 'ut-dallas', 'california-state-univesity-san-bernardino', 'university-of-georgia', 'boston-university', 'csu-fullerton', 'university-of-washington', 'university-of-san-francisco', 'indiana-university', 'penn-state-university', 'stony-brook-university', 'uc-santa-cruz', 'ucla', 'uc-santa-barbara', 'san-francisco-state-university', 'las-positas-college', 'uc-berkeley', 'uc-san-diego', 'uc-davis', 'cal-poly-pomona', 'harvard-college', 'virginia-commonwealth-university')
on conflict (ssa_id) do update set
  socials = excluded.socials,
  leaders = excluded.leaders,
  year = excluded.year,
  is_current = excluded.is_current;

-- ── Events (public fields). Skipping 21 undated. ──
insert into public.events (title, starts_at, ends_at, location, registration_url, description, type, status, ssa_id, year, is_current)
select v.title, v.starts_at::timestamptz, v.ends_at::timestamptz, v.location, null, null, v.type, v.status, s.id, v.year, v.is_current
from (values
  ('Ajeet Cup (Moot Court) 2027', '2027-04-10T12:00:00Z', '2027-04-11T12:00:00Z', null, 'Prof Dev', 'approved', null, '2027', true),
  ('Sikh Ivy League Conference (SILC) 2027', '2027-04-17T12:00:00Z', null, null, 'SSA Collective', 'approved', null, '2027', true),
  ('13Hacks 2027', '2027-01-22T12:00:00Z', '2027-01-24T12:00:00Z', 'Krutch Theater, Clark Kerr Campus, UC Berkeley', 'Prof Dev', 'approved', 'uc-berkeley', '2027', true),
  ('13Hacks 2026 (Hackathon)', '2026-01-23T12:00:00Z', '2026-01-25T12:00:00Z', 'UC Berkeley', 'Prof Dev', 'approved', 'uc-berkeley', '2026', true),
  ('Indiana Conference (Midwest)', '2025-11-15T12:00:00Z', null, 'Purdue', 'SSA Collective', 'approved', 'purdue-university', '2025', true),
  ('Inter-SSA Sports Day / Beach Day', '2025-10-25T12:00:00Z', null, 'SoCal', 'Inter-SSA', 'approved', null, '2025', true),
  ('Leadership Retreat (Fall 2025)', '2025-09-05T12:00:00Z', '2025-09-07T12:00:00Z', 'Groveland', 'SSA Collective', 'approved', null, '2025', true),
  ('Salok M9 Workshops (UC Davis)', '2025-10-04T12:00:00Z', '2025-10-05T12:00:00Z', 'UC Davis', 'Sikhi Dev', 'approved', 'uc-davis', '2025', true),
  ('USM Annual Conference 2026: Jugo Jug Atal', '2026-11-06T12:00:00Z', '2026-11-08T12:00:00Z', 'USC', 'SSA Collective', 'approved', 'university-of-southern-california', '2026', true),
  ('Khalra Event', '2025-09-19T12:00:00Z', null, 'NJ - Rutgers', 'SSA Collective', 'approved', 'rutgers-university-new-brunswick', '2025', true),
  ('Capitol lobbying day', '2026-06-30T12:00:00Z', null, 'Sacramento', 'Advocacy', 'approved', null, '2026', true),
  ('Sikh Awareness Week 2026', '2026-11-16T12:00:00Z', '2026-11-21T12:00:00Z', null, 'SSA Collective', 'approved', null, '2026', true),
  ('Sikh Success Panel (UTD)', '2026-02-28T12:00:00Z', null, 'UT Dallas', 'Prof Dev', 'approved', 'ut-dallas', '2026', true),
  ('Joint Conference (Santa Cruz)', '2025-11-06T12:00:00Z', '2025-11-09T12:00:00Z', 'Santa Cruz', 'Inter-SSA', 'approved', null, '2025', true),
  ('Snap Response Homeless Seva', '2025-12-14T12:00:00Z', null, null, 'SSA Collective', 'approved', null, '2025', true)
) as v(title, starts_at, ends_at, location, type, status, chapter_slug, year, is_current)
left join public.ssas s on s.slug = v.chapter_slug
where not exists (
  select 1 from public.events e where e.title = v.title and e.starts_at = v.starts_at::timestamptz
);

-- ── Page sections (is_current = true) ──
insert into public.page_sections (slug, page_path, heading, body, sort_order, published, is_example, year, is_current) values
  ('mission-master-narrative', '/', 'Mission (master narrative version)', 'A structured ecosystem for Sikh youth—developing purpose, capacity, and knowledge through mentorship, unparalleled access to opportunities, and transformative exposure. We empower Sikh students and young professionals through values-driven leadership development, mentorship, skill-building, and community engagement. By cultivating purpose, deepening spiritual knowledge, developing core competencies, and forging powerful networks, we aim to spark a movement of youth changemakers.', 10, true, false, 'Master narrative, 2026', true),
  ('mission-bylaws-2020', '/', 'Mission (bylaws version)', 'United Sikh Movement (USM) strives to strengthen the Sikh community by building a structural foundation, providing a variety of resources and presenting networking opportunities for Sikh Students Associations. USM grounds its projects and structures in four principles centered around Simran (Spirituality), Seva (Philanthropy), Sangat (Community), and Academics. USM also unites Sikh youth through comprehensive community building, philanthropy, and political organization. Furthermore, USM provides students opportunities to engage critically on issues pertaining to Sikhism to incubate and inspire the present and future Sangat members and leaders.', 11, true, false, 'Bylaws 2020', true),
  ('principles', '/', 'Principles', 'Simran (Spirituality), Seva (Philanthropy), Sangat (Community), and Academics', 20, true, false, null, true),
  ('about-org-overview-h-b-fuller-draft', '/about', 'Org overview (H.B. Fuller draft)', 'United Sikh Movement (USM) is a national nonprofit founded in 2014 and incorporated in 2019, building a structured ecosystem for Sikh youth and young professionals across the United States. USM operates through three interconnected branches: the SSA Collective, which supports and coordinates a network of 40+ Sikh Student Associations reaching an estimated 2,500+ students nationwide; Professional Development, which creates pathways for Sikh youth to enter and lead in professional spaces through conferences, case competitions, and hackathons; and Sikhi Development, which strengthens the identity foundation that underlies effective leadership.', 10, true, false, 'Aug 2026', true),
  ('about-org-description-rtf-new-version-426-words-excerpted-opening', '/about', 'Org description (RTF new version, ~426 words, excerpted opening)', 'Being Sikh on a college campus in America is an experience of enormous potential and real complexity. United Sikh Movement (USM) exists to make sure no student has to figure it out alone. USM is a national nonprofit building a structured ecosystem for Sikh youth and young professionals across the United States. Founded in 2014 and incorporated as a national nonprofit in 2019, USM has grown from a grassroots student effort into a structured organization with staff, programming, and a national presence.', 11, true, false, 'May 2026', true),
  ('about-short-company-description', '/about', 'Short company description', 'United Sikh Movement (USM) was established to create a productive and unified home for Sikh youth through SSA (Sikh Students Associations). USM has successfully formed a central hub for SSA. The organization focuses on strengthening the Sikh community by providing resources, networking opportunities, and a solid foundation based on four principles: Simran (Spirituality), Seva (Philanthropy), Sangat (Community), and Academics.', 12, true, false, '2025', true),
  ('about-org-background-origin-story', '/about', 'Org background (origin story)', 'United Sikh Movement came to life when a group of students wanted to make SSA a productive home for Sikh youth. SSA''s have been around since the 60s, but they have lacked a withstanding purpose and sense of unity. These students reached out to SSA presidents and in a short time, they mobilized for unity, and more importantly, for a movement. Currently, for the first time in California history, a single organization has successfully created a headquarters for the SSAs!', 13, true, false, '2023', true),
  ('about-fiscal-sponsorship-for-ssas', '/about', 'Fiscal sponsorship for SSAs', 'United Sikh Movement (USM) supports Sikh Student Associations (SSAs) across the country with fundraising strategy, fiscal sponsorship, paperwork, and institutional navigation. You may use USM''s EIN for fundraising, donations, corporate partnerships, and grant-related activities at any time; simply coordinate with your designated SSA Coordinator.', 14, true, false, 'Sep 2026', true),
  ('impact-openai-2025-impact-answer', '/impact', 'OpenAI 2025 impact answer', 'United Sikh Movement in this last year worked with 40+ Sikh Student Chapters across the nation, reaching over 1500 students within these chapters, in addition to 1,100 attendees and alumni we capture through our events. One change we have documented within the attendees we have served through professional development opportunities, is that 75% of the attendees reported to walk away with 3 or more meaningful mentor connections from our events.', 10, true, false, 'Oct 2025', true),
  ('impact-chapter-growth-stat-master-narrative', '/impact', 'Chapter growth stat (master narrative)', '40+ Sikh student association chapters are within our network. Majority of the chapters in the nation. 63% growth in our chapters over the last 2 years.', 11, true, false, 'Master narrative, 2026', true),
  ('impact-13hacks-spring-2026-impact-stats', '/impact', '13Hacks Spring 2026 impact stats', 'During its Spring 2026 cohort, 100 participants from 9 states connected with 26 mentors from 20+ companies, including NVIDIA, Amazon, and Neuralink. Sixty-three percent of participants were first-time hackathon attendees and 55 percent traveled from out of state. Ninety-four percent rated the experience good or excellent, 87.5 percent left with a mentor connection, and three student teams are now pursuing their hackathon projects as startups. (Also: 80.6 percent of 13Hacks participants reported a tangible opportunity.)', 12, true, false, 'Spring 2026 cohort', true),
  ('impact-ssa-network-growth-and-event-attendance-growth', '/impact', 'SSA network growth and event attendance growth', 'SSA collective has grown significantly over the past two years, expanding from 20 SSAs primarily located in California to 40+ SSAs today across California, Indiana and the Tri-State area. USM''s overall event attendance has grown annually, from 385 attendees in 2024, to 1,032 attendees last year and 1,736 attendees this year. The total reach of USM and SSA programming now exceeds 3,000 students and young professionals.', 13, true, false, 'Aug 2026', true),
  ('impact-event-reach-fall-2025-spring-2026', '/impact', 'Event reach Fall 2025 + Spring 2026', 'USM Events sheet totals: Fall 2025 attendance 1,306; Spring 2026 attendance 472; combined 1,778. 13Hacks 2026: 91 attendees, 65 hackers, 26 mentors, half from out of state. Sikh Awareness Week 2025: 535 attendees across 10 SSAs.', 14, true, false, 'Jul 2026', true),
  ('impact-lsat-prep-reach', '/impact', 'LSAT prep reach', 'LSAT prep: 22 universities represented across 9 states, Washington, D.C., and Ontario, Canada (California 10, New York 2, New Jersey 2, Texas 2, Michigan 1, Indiana 1, Ohio 1, Pennsylvania 1, D.C. 1, Ontario 1).', 15, true, false, 'KPI Tracking List', true),
  ('impact-dvn-campaign-track-record', '/impact', 'DVN campaign track record', 'USM has placed in the top three for the last five DVN campaigns.', 16, true, false, 'Nov 11, 2026 staff meeting', true),
  ('impact-historic-event-attendance', '/impact', 'Historic event attendance', 'Annual Inter-SSA Conference: 37 (2015), 79 (2016), 194 (2017), 173 (2018). Camp Kudrat: 81 (2018), 51 (2019). Leadership Retreat: 20 (2016), 39 (2017), 53 (2018).', 17, true, false, 'Impact Numbers sheet', true),
  ('impact-leaders-trained', '/impact', 'Leaders trained', '120+ leaders trained across the nation.', 18, true, false, 'Annual Report 2026 draft', true),
  ('partners-0', '/partners', 'Movement partners list (RTF draft)', 'Jakara Movement (community building, local government advocacy, youth mobilization, university policy work); Sikh Coalition (civil rights advocacy, campus education, hate crime responses); SALDEF (youth education, internships, mobilization); Muslim Students Association of the US and Canada; Convergence Strategies; Khalsa Aid; Anandpur Institute.', 10, true, false, 'May 2026', true)
on conflict (slug) do update set heading = excluded.heading, body = excluded.body, year = excluded.year, is_current = excluded.is_current;

-- ── Programs ──
insert into public.programs_content (slug, title, summary, body, sort_order, published, is_example, year, is_current) values
  ('ssa-collective', 'SSA Collective', 'SSA Collective strengthens and sustains Sikh collegiate communities by providing national infrastructure, mentorship, leadership development, and organizational support for Sikh St…', 'SSA Collective strengthens and sustains Sikh collegiate communities by providing national infrastructure, mentorship, leadership development, and organizational support for Sikh Student Associations across the United States. Through chapter advising, leadership training, professional development opportunities, resource-sharing, and intercollegiate collaboration, the program equips Sikh students to build sustainable campus organizations and grow as values-driven leaders.', 10, true, false, 'Master narrative, 2026', true),
  ('ssa-collective-1', 'SSA Collective', 'Today, the network supports 40+ Sikh Student Association chapters nationwide, making it the largest coordinated Sikh collegiate network in the United States and the only organizati…', 'Today, the network supports 40+ Sikh Student Association chapters nationwide, making it the largest coordinated Sikh collegiate network in the United States and the only organization providing national support specifically for Sikh collegiate spaces. SSA Collective is the only national initiative dedicated specifically to supporting Sikh collegiate spaces across the United States.', 11, true, false, 'Master narrative, 2026', true),
  ('fateh-professional-development', 'Fateh Professional Development', 'The Professional Development Program equips Sikh students and young professionals with the mentorship, exposure, skills, and networks needed to thrive in competitive career fields …', 'The Professional Development Program equips Sikh students and young professionals with the mentorship, exposure, skills, and networks needed to thrive in competitive career fields while remaining grounded in Sikh values. Through conferences, hackathons, case competitions, mock trials, alumni panels, mentorship opportunities, and a national Sikh professional networking platform, the program connects students to industry leaders and hands-on learning experiences.', 12, true, false, 'Master narrative, 2026', true),
  ('13hacks', '13Hacks', '13Hacks is a Hackathon determined to equip Sikh students with the skills, network, and mindset to become innovators, changemakers & leaders across industries with discerning intell…', '13Hacks is a Hackathon determined to equip Sikh students with the skills, network, and mindset to become innovators, changemakers & leaders across industries with discerning intellect. Our community has the talent; what''s missing is the ecosystem. There is no ecosystem for Sikh students to gain the exposure that helps them dream bigger. 13Hacks exists to bridge that gap. It connects Sikh students with the mentors, skills, and networks that accelerate their professional growth.', 13, true, false, 'Jan 2026 (lightly trimmed from the brief)', true),
  ('leadership-retreat', 'Leadership Retreat', 'Leadership Retreat is the one time each year that SSA leaders from across the region are in the same space for a full weekend. It''s the place where SSA leaders leave with instituti…', 'Leadership Retreat is the one time each year that SSA leaders from across the region are in the same space for a full weekend. It''s the place where SSA leaders leave with institutional knowledge, real relationships, and a shared sense of purpose. Attendees leave with: institutional knowledge, lifelong connections, new ideas in motion, grounded purpose.', 14, true, false, 'May 2026 (trimmed)', true),
  ('safal-summit', 'Safal Summit', 'USM''s Summit supports underrepresented and first-generation students access mentorship, professional networks, and career opportunities that are often out of reach. Through industr…', 'USM''s Summit supports underrepresented and first-generation students access mentorship, professional networks, and career opportunities that are often out of reach. Through industry-focused workshops, skill-building sessions, and networking opportunities, students gain practical tools for career success. The conference supports over 100 students annually, primarily from New York and New Jersey, connecting them with mentors and professionals who provide ongoing guidance. Summit is hosted in NYC.', 15, true, false, 'Jul 2026', true),
  ('langar-seva-sacramento', 'Langar Seva (Sacramento)', 'Since Summer 2019, United Sikh Movement''s Sacramento youth chapters have operated a youth-led Langar Seva program that addresses food insecurity across the Greater Sacramento regio…', 'Since Summer 2019, United Sikh Movement''s Sacramento youth chapters have operated a youth-led Langar Seva program that addresses food insecurity across the Greater Sacramento region. Youth Volunteers partner with local Sikh temples to prepare, package, and distribute fresh meals and essential supplies to individuals experiencing homelessness. To date, the program has served over 30,000 meals while developing young leaders committed to service, compassion, and community engagement.', 16, true, false, 'Jul 2026', true)
on conflict (slug) do update set title = excluded.title, summary = excluded.summary, body = excluded.body, year = excluded.year, is_current = true;

-- ── Team ──
insert into public.team_members (slug, name, title_role, bio, sort_order, published, is_example, year, is_current) values
  ('harsimran-kaur', 'Harsimran Kaur', 'Executive Director', null, 10, true, false, null, true)
on conflict (slug) do update set name = excluded.name, title_role = excluded.title_role, year = excluded.year, is_current = true;


-- ============================================================
-- EXAMPLE operational rows (NOT real USM pipeline data)
-- ============================================================

insert into public.grants (title, funder, amount, deadline, platform_url, stage, notes, draft_zero_checklist, is_example) values
  ('EXAMPLE Community Grant', 'EXAMPLE Funder Foundation', 5000, current_date + 45, 'https://example.org/apply', 'research',
   'EXAMPLE placeholder — replace via internal import.',
   '[{"item":"Create platform account","done":false},{"item":"Read open application","done":false},{"item":"Collect all questions","done":false},{"item":"Answer in a Google Doc","done":false},{"item":"Flag anything unsure","done":false}]'::jsonb,
   true),
  ('EXAMPLE Youth Leadership Award', 'EXAMPLE Civic Trust', 10000, current_date + 20, 'https://example.org/youth', 'draft_zero',
   'EXAMPLE placeholder for Draft Zero checklist UI.',
   '[{"item":"Create platform account","done":true},{"item":"Read open application","done":true},{"item":"Collect all questions","done":false},{"item":"Answer in a Google Doc","done":false},{"item":"Flag anything unsure","done":false}]'::jsonb,
   true),
  ('EXAMPLE Reporting Sample', 'EXAMPLE State Arts Board', 2500, current_date - 10, null, 'reporting_due',
   'EXAMPLE awarded grant with reporting due.', '[]'::jsonb, true);

insert into public.projects (title, description, status, due_date, is_example) values
  ('EXAMPLE Conference Prep', 'EXAMPLE project for dashboard board UI.', 'active', current_date + 30, true);

insert into public.tasks (project_id, title, description, status, due_date, is_example)
select p.id, t.title, t.description, t.status, current_date + t.due_off, true
from public.projects p
cross join (values
  ('EXAMPLE Book venue', 'Placeholder task', 'todo', 7),
  ('EXAMPLE Confirm speakers', 'Placeholder task', 'in_progress', 14),
  ('EXAMPLE Publish event page', 'Placeholder task', 'done', -3)
) as t(title, description, status, due_off)
where p.title = 'EXAMPLE Conference Prep' and p.is_example
  and not exists (select 1 from public.tasks x where x.title = t.title and x.is_example);

insert into public.announcements (slug, title, body, published, is_example, is_current) values
  ('example-welcome', 'EXAMPLE: Welcome announcement', 'Example body for the announcements table.', true, true, true)
on conflict (slug) do nothing;

insert into public.faqs (slug, question, answer, category, sort_order, published, is_example, is_current) values
  ('example-how-to-join', 'EXAMPLE: How do I join an SSA?', 'Example answer — replace with real FAQ content.', 'general', 10, true, true, true)
on conflict (slug) do nothing;

insert into public.ai_helpers (slug, name, description, status, is_example) values
  ('example-content-editor', 'EXAMPLE Content Editor', 'Stub AI helper that proposes copy edits for director approval.', 'active', true)
on conflict (slug) do nothing;

insert into public.content_changes (table_name, row_id, field_name, before_json, after_json, source, approved, notes, is_example)
select 'announcements', a.id, 'body',
  jsonb_build_object('body', a.body),
  jsonb_build_object('body', 'EXAMPLE proposed rewrite awaiting director approval.'),
  'ai', null, 'EXAMPLE pending AI edit for /dashboard/ai queue.', true
from public.announcements a
where a.slug = 'example-welcome'
  and not exists (select 1 from public.content_changes c where c.is_example and c.notes like 'EXAMPLE pending AI edit%');

insert into public.help_requests (ssa_id, category, description, urgency, status, is_example)
select s.id, 'event_help', 'EXAMPLE: Need help finding a speaker for our kickoff.', 'normal', 'new', true
from public.ssas s
where s.is_current
order by s.name
limit 1;

insert into public.email_list_segments (slug, name, description, subscriber_count, is_example) values
  ('example-students', 'EXAMPLE Students', 'Placeholder segment count for dashboard email tab.', 0, true)
on conflict (slug) do nothing;
