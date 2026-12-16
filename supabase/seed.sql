-- ============================================================
-- USM Platform — seed data
-- ============================================================
-- Run AFTER all migrations (001-011). Safe to re-run: every insert is
-- `on conflict do nothing`.
--
-- Two kinds of rows:
--   * REAL    — the chapter roster (copied from seed_all_ssas.sql). Not labelled.
--   * EXAMPLE — placeholder content so the dashboard has something to show.
--               Every example row is marked `-- EXAMPLE` here AND carries
--               is_example = true (slugs start with `example-`). Delete them with:
--                 delete from public.<table> where is_example;
--
-- No phone numbers, personal emails, street addresses or donor data in this file.
-- Example rows have no owner (owner_id null) because profiles are tied to real
-- auth users; assign owners in the dashboard.
-- ============================================================

-- ── REAL: SSA chapter roster (82 chapters, same as seed_all_ssas.sql) ──
insert into public.ssas
  (slug, name, school, city, state, latitude, longitude, instagram_handle, status)
values
  ('fresno-gurbani', 'Fresno Gurbani Club', 'CSU Fresno', 'Fresno', 'CA', 36.7378, -119.7871, 'fresnostate_gurbani_club', 'live'),
  ('fresno-state', 'Fresno State SSA', 'CSU Fresno', 'Fresno', 'CA', 36.7378, -119.7871, 'fresnostate_ssa', 'live'),
  ('sacstate', 'SSA Sac State', 'CSU Sacramento', 'Sacramento', 'CA', 38.5816, -121.4944, 'ssasacstate', 'live'),
  ('stanstate', 'SSA Stan State', 'CSU Stanislaus', 'Turlock', 'CA', 37.4947, -120.8466, 'stanstatessa', 'live'),
  ('ucdavis', 'UCD SSA', 'UC Davis', 'Davis', 'CA', 38.5449, -121.7405, 'ssaucd', 'live'),
  ('ucmerced', 'SSA UCM', 'UC Merced', 'Merced', 'CA', 37.3022, -120.4830, 'ssaucm', 'live'),
  ('uop', 'UOP SSA', 'University of the Pacific', 'Stockton', 'CA', 37.9577, -121.2908, 'ssa_uop', 'live'),
  ('csueastbay', 'SSAEB', 'CSU East Bay', 'Hayward', 'CA', 37.6688, -122.0808, 'ssa.eastbay', 'live'),
  ('ohlone', 'SSA Ohlone', 'Ohlone College', 'Fremont', 'CA', 37.5485, -121.9886, 'ssaohlone', 'live'),
  ('stanford', 'Stanford University SSA', 'Stanford University', 'Stanford', 'CA', 37.4275, -122.1697, 'stanfordsikhs', 'live'),
  ('sfsu', 'SFSU SSA', 'San Francisco State University', 'San Francisco', 'CA', 37.7749, -122.4194, 'sfsu_ssa', 'live'),
  ('sjsu', 'SJSU SSA', 'San Jose State University', 'San Jose', 'CA', 37.3382, -121.8863, 'ssasjsu', 'live'),
  ('santaclara', 'Sikhs of Santa Clara', 'Santa Clara University', 'Santa Clara', 'CA', 37.3541, -121.9552, 'scusikhs', 'live'),
  ('berkeley', 'UCBSSA', 'UC Berkeley', 'Berkeley', 'CA', 37.8715, -122.2730, 'ucbssa', 'live'),
  ('ucsc', 'SSA UC Santa Cruz', 'UC Santa Cruz', 'Santa Cruz', 'CA', 36.9741, -122.0308, 'ucsc_ssa', 'live'),
  ('usf', 'SSA USFCA', 'University of San Francisco', 'San Francisco', 'CA', 37.7749, -122.4380, 'ssa.usfca', 'live'),
  ('calpolypomona', 'CPP Sikh Student Association', 'Cal Poly Pomona', 'Pomona', 'CA', 34.0551, -117.7500, 'cppssa', 'live'),
  ('calpolyslo', 'Cal Poly SSA', 'Cal Poly SLO', 'San Luis Obispo', 'CA', 35.2828, -120.6596, 'calpolyssa', 'live'),
  ('csufullerton', 'SSA CSUF', 'CSU Fullerton', 'Fullerton', 'CA', 33.8704, -117.9243, 'csufssa', 'live'),
  ('csulb', 'CSULB SSA', 'CSU Long Beach', 'Long Beach', 'CA', 33.7701, -118.1937, 'ssa_csulb', 'live'),
  ('csun', 'CSUN SSA', 'CSU Northridge', 'Los Angeles', 'CA', 34.2381, -118.5301, 'csun_ssa', 'live'),
  ('csusb', 'CSUSB SSA', 'CSU San Bernardino', 'San Bernardino', 'CA', 34.1083, -117.2898, 'csusbssa', 'live'),
  ('occ', 'SSA at OCC', 'Orange Coast College', 'Costa Mesa', 'CA', 33.6411, -117.9187, 'ssa.occ', 'live'),
  ('uci', 'SSA UCI', 'UC Irvine', 'Irvine', 'CA', 33.6846, -117.8265, 'ssa.ucirvine', 'live'),
  ('ucla', 'SSA UCLA', 'UC Los Angeles', 'Los Angeles', 'CA', 34.0689, -118.4452, 'ucla_ssa', 'live'),
  ('ucr', 'Sikh Student Association at UCR', 'UC Riverside', 'Riverside', 'CA', 33.9737, -117.3281, 'ssa_ucr', 'live'),
  ('ucsd', 'UCSD SSA', 'UC San Diego', 'La Jolla', 'CA', 32.8328, -117.2713, 'ssa_ucsd', 'live'),
  ('ucsb', 'UCSB SSA', 'UC Santa Barbara', 'Santa Barbara', 'CA', 34.4140, -119.8489, 'ucsbssa', 'live'),
  ('usc', 'USC SSA', 'University of Southern California', 'Los Angeles', 'CA', 34.0224, -118.2851, 'uscsikhs', 'live'),
  ('sdsu', 'SDSU SSA', 'San Diego State University', 'San Diego', 'CA', 32.7757, -117.0719, 'sdsu_ssa', 'live'),
  ('brown', 'Brown SSA', 'Brown University', 'Providence', 'RI', 41.8240, -71.4128, 'brownsikhs', 'live'),
  ('yale', 'Yale SSA', 'Yale University', 'New Haven', 'CT', 41.3083, -72.9279, 'sikhsofyale', 'live'),
  ('umass-amherst', 'UMass Amherst SSA', 'University of Massachusetts – Amherst', 'Amherst', 'MA', 42.3732, -72.5199, 'umass_ssa', 'live'),
  ('harvard', 'SACH', 'Harvard University', 'Cambridge', 'MA', 42.3736, -71.1097, 'harvardsikhs', 'live'),
  ('baruch', 'Baruch Sikhs', 'Baruch College', 'New York City', 'NY', 40.7402, -73.9834, 'baruchsikhs', 'live'),
  ('st-johns', 'SJUAVAAZ', 'St. John''s University', 'New York City', 'NY', 40.7268, -73.7918, 'sjuavaaz', 'live'),
  ('nyu', 'SSA at NYU', 'New York University', 'New York City', 'NY', 40.7295, -73.9965, 'nyu_sikhassociation', 'live'),
  ('stony-brook', 'Stony Brook SSA', 'Stony Brook University', 'Stony Brook', 'NY', 40.9126, -73.1234, 'stonybrookssa', 'live'),
  ('buffalo', 'UB SSA', 'SUNY University at Buffalo', 'Amherst', 'NY', 42.9784, -78.7997, 'ub_ssa', 'live'),
  ('hofstra', 'Hofstra SSA', 'Hofstra University', 'Hempstead', 'NY', 40.7062, -73.6187, 'ssahofstra', 'live'),
  ('cornell', 'Cornell SSA', 'Cornell University', 'Ithaca', 'NY', 42.4534, -76.4735, 'cornellsikhs', 'live'),
  ('rutgers-nb', 'RU Sikh', 'Rutgers University – New Brunswick', 'New Brunswick', 'NJ', 40.5008, -74.4474, 'rutgerssikh', 'live'),
  ('rutgers-camden', 'The SSA at Rutgers University – Camden', 'Rutgers University – Camden', 'Camden', 'NJ', 39.9259, -75.1196, 'rucssa', 'live'),
  ('njit', 'NJIT SSA', 'New Jersey Institute of Technology', 'Newark', 'NJ', 40.7420, -74.1787, 'njitsikhs', 'live'),
  ('fordham', 'Fordham Sikhs', 'Fordham University', 'Bronx', 'NY', 40.8617, -73.8858, 'fordham_sikhs', 'live'),
  ('pittsburgh', 'Pittsburgh SSA', 'Carnegie Mellon University & University of Pittsburgh', 'Pittsburgh', 'PA', 40.4406, -79.9959, 'pittsburgh_ssa', 'live'),
  ('columbia', 'Columbia SSA', 'Columbia University', 'New York City', 'NY', 40.8075, -73.9626, 'columbiasikhs', 'live'),
  ('iu-bloomington', 'IU SSA', 'Indiana University – Bloomington', 'Bloomington', 'IN', 39.1653, -86.5264, 'ssa.iu', 'live'),
  ('purdue', 'Purdue SSA', 'Purdue University', 'Lafayette', 'IN', 40.4237, -86.9212, 'ssa.purdue', 'live'),
  ('notre-dame', 'Notre Dame C.S.S. SSA', 'University of Notre Dame', 'Notre Dame', 'IN', 41.7002, -86.2379, 'notredamessa', 'live'),
  ('uic', 'Sikh and Punjabi Student Association at UIC', 'University of Illinois at Chicago', 'Chicago', 'IL', 41.8708, -87.6505, 'ssa.atuic', 'live'),
  ('uiuc', 'SSA UIUC', 'University of Illinois Urbana-Champaign', 'Champaign', 'IL', 40.1164, -88.2434, 'uiuc_ssa', 'live'),
  ('uw-madison', 'SSA UW Madison', 'University of Wisconsin – Madison', 'Madison', 'WI', 43.0731, -89.4012, 'ssauwmadison', 'live'),
  ('umn', 'SSA UMN', 'University of Minnesota', 'Minneapolis', 'MN', 44.9778, -93.2650, 'ssa_umn', 'live'),
  ('john-carroll', 'SSA @ JCU', 'John Carroll University', 'University Heights', 'OH', 41.5023, -81.5065, 'jcu_ssa', 'live'),
  ('cwru', 'CWRU SSA', 'Case Western Reserve University', 'Cleveland', 'OH', 41.5044, -81.6083, 'cwru.ssa', 'live'),
  ('msu', 'SSA @ MSU', 'Michigan State University', 'East Lansing', 'MI', 42.7360, -84.4839, 'spartansikhs', 'live'),
  ('michigan', 'SSA at UM', 'University of Michigan', 'Ann Arbor', 'MI', 42.2808, -83.7430, 'michigansikhs', 'live'),
  ('umkc', 'SSA at UMKC', 'University of Missouri – Kansas City', 'Kansas City', 'MO', 39.0997, -94.5786, 'ssa_umkc', 'live'),
  ('georgetown', 'Georgetown SSA', 'Georgetown University', 'Washington', 'DC', 38.9076, -77.0723, 'gusikhstudents', 'live'),
  ('gwu', 'GWU SSA', 'George Washington University', 'Washington', 'DC', 38.9007, -77.0473, 'gwsikhs', 'live'),
  ('unc', 'UNC SSA', 'University of North Carolina', 'Chapel Hill', 'NC', 35.9132, -79.0558, 'uncssa', 'live'),
  ('gmu', 'GMU SSA', 'George Mason University', 'Fairfax', 'VA', 38.8462, -77.3064, 'gmu_ssa', 'live'),
  ('uva', 'SSA @ UVA', 'University of Virginia', 'Charlottesville', 'VA', 38.0293, -78.4767, 'ssaatuva', 'live'),
  ('vcu', 'SSA of VCU', 'Virginia Commonwealth University', 'Richmond', 'VA', 37.5407, -77.4360, 'ssa_vcu', 'live'),
  ('virginia-tech', 'VT SSA', 'Virginia Tech', 'Blacksburg', 'VA', 37.2296, -80.4139, 'virginiatechssa', 'live'),
  ('umd', 'SSA @ UMD', 'University of Maryland', 'College Park', 'MD', 38.9897, -76.9378, 'umdssa', 'live'),
  ('uab', 'SSA @ UAB', 'University of Alabama at Birmingham', 'Birmingham', 'AL', 33.5186, -86.8104, 'uab.ssa', 'live'),
  ('tamu', 'TAMU SSA', 'Texas A&M University', 'College Station', 'TX', 30.6280, -96.3344, 'tamu.ssa', 'live'),
  ('ut-dallas', 'SSA at UT Dallas', 'University of Texas at Dallas', 'Dallas', 'TX', 32.9857, -96.7500, 'utd.ssa', 'live'),
  ('ut-austin', 'UT SSA', 'University of Texas at Austin', 'Austin', 'TX', 30.2672, -97.7431, 'texas_ssa', 'live'),
  ('uf', 'UF SSA', 'University of Florida', 'Gainesville', 'FL', 29.6516, -82.3248, 'ssa.uf', 'live'),
  ('uw-seattle', 'SSA @ UW', 'University of Washington', 'Seattle', 'WA', 47.6062, -122.3321, 'ssa_uw', 'live'),
  ('kentridge', 'Kentridge SSA', 'Kentridge High School', 'Kent', 'WA', 47.3809, -122.2348, 'kentridgessa', 'live'),
  ('ubc', 'UBC Sikh Students'' Association', 'University of British Columbia', 'Surrey', 'BC', 49.1913, -122.8490, 'ssaubc', 'live'),
  ('uofc', 'SSA UofC', 'University of Calgary', 'Calgary', 'AB', 51.0447, -114.0719, 'ssauofc', 'live'),
  ('bow-valley', 'SSA BVC', 'Bow Valley College', 'Calgary', 'AB', 51.0447, -114.0719, 'ssa_bvc', 'live'),
  ('york', 'York University Sikh Student Association', 'York University', 'Toronto', 'ON', 43.7735, -79.5019, 'york.sikhs', 'live'),
  ('ottawa', 'UOTTAWA SSA', 'University of Ottawa', 'Ottawa', 'ON', 45.4215, -75.6972, 'uottawa_ssa', 'live'),
  ('western', 'Western Sikh Students', 'Western University', 'London', 'ON', 42.9849, -81.2453, 'western_ssa', 'live'),
  ('concordia', 'Concordia SSA', 'Concordia University', 'Montreal', 'QC', 45.5017, -73.5673, 'concordia_ssa', 'live'),
  ('castlebrook', 'Castlebrook SSA', 'Castlebrook Secondary School', 'Brampton', 'ON', 43.7315, -79.7624, 'castlebrookssa', 'live')
on conflict (slug) do nothing;

-- ============================================================
-- EXAMPLE rows below — placeholders, not real USM content or data.
-- ============================================================

-- EXAMPLE: page sections
insert into public.page_sections (slug, page_path, heading, body, sort_order, published, is_example) values
  ('example-home-hero', '/', 'EXAMPLE: Welcome to the United Sikh Movement', 'Example body text. Replace with the real homepage hero copy.', 10, true, true),
  ('example-about-mission', '/about', 'EXAMPLE: Our mission', 'Example mission statement placeholder.', 10, true, true)
on conflict (slug) do nothing;

-- EXAMPLE: announcements
insert into public.announcements (slug, title, body, starts_at, ends_at, published, is_example) values
  ('example-welcome-back', 'EXAMPLE: Welcome back, chapters', 'Example announcement body.', null, null, true, true),
  ('example-draft-announcement', 'EXAMPLE: Unpublished draft', 'Example draft, visible to staff only.', null, null, false, true)
on conflict (slug) do nothing;

-- EXAMPLE: FAQs
insert into public.faqs (slug, question, answer, category, sort_order, published, is_example) values
  ('example-how-to-start-ssa', 'EXAMPLE: How do I start an SSA at my school?', 'Example answer. Replace with the real steps.', 'chapters', 10, true, true),
  ('example-how-to-donate', 'EXAMPLE: How can I support USM?', 'Example answer. Replace with the real giving options.', 'giving', 20, true, true)
on conflict (slug) do nothing;

-- EXAMPLE: programs
insert into public.programs_content (slug, title, summary, body, sort_order, published, is_example) values
  ('example-leadership-program', 'EXAMPLE: Leadership program', 'Example one-line summary.', 'Example program description.', 10, true, true),
  ('example-seva-day', 'EXAMPLE: Seva day', 'Example one-line summary.', 'Example program description.', 20, true, true)
on conflict (slug) do nothing;

-- EXAMPLE: team (names/titles only)
insert into public.team_members (slug, name, title_role, bio, sort_order, published, is_example) values
  ('example-team-member-1', 'EXAMPLE: Team Member One', 'Executive Director', 'Example bio.', 10, true, true),
  ('example-team-member-2', 'EXAMPLE: Team Member Two', 'Programs Lead', 'Example bio.', 20, true, true)
on conflict (slug) do nothing;

-- EXAMPLE: chapter landing-page content (attaches to a real chapter row, if present)
insert into public.chapter_page_content (ssa_id, about, join_url, socials, leaders, is_example)
select id,
       'EXAMPLE: about text for this chapter.',
       'https://example.org/join',
       '{"instagram": "example_handle"}'::jsonb,
       '[{"name": "EXAMPLE Leader", "role": "President"}]'::jsonb,
       true
from public.ssas where slug = 'fresno-state'
on conflict (ssa_id) do nothing;

-- EXAMPLE: grants (one per interesting stage)
insert into public.grants
  (id, title, funder, amount, deadline, platform_url, doc_link, notes, decision_date, report_due, stage, draft_zero_checklist, is_example) values
  ('00000000-0000-4000-8000-0000000000a1', 'EXAMPLE: Community programs grant', 'EXAMPLE Foundation', 25000, current_date + 45,
   'https://example.org/apply', 'https://example.org/doc', 'Example notes.', null, null, 'research', '[]', true),
  ('00000000-0000-4000-8000-0000000000a2', 'EXAMPLE: Youth leadership grant', 'EXAMPLE Family Fund', 50000, current_date + 30,
   'https://example.org/apply', 'https://example.org/doc', 'Example notes.', null, null, 'draft_zero',
   '[{"item": "Problem statement", "done": true}, {"item": "Budget", "done": false}, {"item": "Letters of support", "done": false}]', true),
  ('00000000-0000-4000-8000-0000000000a3', 'EXAMPLE: Awarded grant needing a report', 'EXAMPLE Trust', 15000, current_date - 120,
   'https://example.org/apply', 'https://example.org/doc', 'Example notes.', current_date - 60, current_date + 14, 'reporting_due', '[]', true)
on conflict (id) do nothing;

-- EXAMPLE: projects
insert into public.projects (id, title, description, status, due_date, linked_grant_id, is_example) values
  ('00000000-0000-4000-8000-0000000000b1', 'EXAMPLE: Fall chapter leadership summit', 'Example project description.', 'active', current_date + 60,
   '00000000-0000-4000-8000-0000000000a2', true),
  ('00000000-0000-4000-8000-0000000000b2', 'EXAMPLE: Website refresh', 'Example project description.', 'planned', current_date + 90, null, true)
on conflict (id) do nothing;

-- EXAMPLE: tasks
insert into public.tasks (id, project_id, title, description, status, due_date, linked_grant_id, is_example) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'EXAMPLE: Book venue', 'Example task.', 'todo', current_date + 10, null, true),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b1', 'EXAMPLE: Finish budget section', 'Example task.', 'in_progress', current_date + 7,
   '00000000-0000-4000-8000-0000000000a2', true),
  ('00000000-0000-4000-8000-0000000000c3', null, 'EXAMPLE: Standalone task', 'Example task with no project.', 'todo', current_date + 3, null, true)
on conflict (id) do nothing;

-- EXAMPLE: help requests (attach to a real chapter row, if present)
insert into public.help_requests (id, ssa_id, category, description, urgency, status, is_example)
select '00000000-0000-4000-8000-0000000000d1', id, 'speaker',
       'EXAMPLE: We would like a guest speaker for our fall kickoff.', 'normal', 'new', true
from public.ssas where slug = 'ucdavis'
on conflict (id) do nothing;

insert into public.help_requests (id, ssa_id, category, description, urgency, status, is_example)
select '00000000-0000-4000-8000-0000000000d2', id, 'funding',
       'EXAMPLE: Need help covering venue costs for our annual dinner.', 'high', 'in_review', true
from public.ssas where slug = 'ubc'
on conflict (id) do nothing;

-- EXAMPLE: email list segments (stub for the Mailchimp sync; no subscribers seeded)
insert into public.email_list_segments (slug, name, description, filter, mailchimp_tag, is_example) values
  ('example-students', 'EXAMPLE: Students', 'Newsletter subscribers with segment = student.', '{"segment": "student"}', 'segment:student', true),
  ('example-alumni-donors', 'EXAMPLE: Alumni and donors', 'Newsletter subscribers with segment = alumni_donor.', '{"segment": "alumni_donor"}', 'segment:alumni_donor', true)
on conflict (slug) do nothing;

-- EXAMPLE: AI helpers
insert into public.ai_helpers (slug, name, description, status, is_example) values
  ('example-content-editor', 'EXAMPLE: Content editor', 'Proposes edits to site copy; every edit is logged to content_changes for approval.', 'active', true),
  ('example-grant-researcher', 'EXAMPLE: Grant researcher', 'Finds and summarizes candidate grants.', 'draft', true)
on conflict (slug) do nothing;

-- EXAMPLE: pending AI edits awaiting director approval (approved = null)
insert into public.content_changes
  (id, table_name, row_id, field_name, before_json, after_json, source, approved, notes, is_example)
select '00000000-0000-4000-8000-0000000000e1', 'page_sections', id, 'heading',
       to_jsonb(heading), '"EXAMPLE: A proposed new heading"'::jsonb, 'ai', null,
       'EXAMPLE pending change from the AI content editor.', true
from public.page_sections where slug = 'example-home-hero'
on conflict (id) do nothing;

insert into public.content_changes
  (id, table_name, row_id, field_name, before_json, after_json, source, approved, notes, is_example)
select '00000000-0000-4000-8000-0000000000e2', 'faqs', id, 'answer',
       to_jsonb(answer), '"EXAMPLE: A proposed rewritten answer"'::jsonb, 'ai', null,
       'EXAMPLE pending change from the AI content editor.', true
from public.faqs where slug = 'example-how-to-donate'
on conflict (id) do nothing;

-- NOT seeded on purpose: donors, gifts, google_ads_metrics, ai_messages,
-- profiles. Those hold personal data or depend on real auth users.
-- To make yourself the first director, sign up once, then run:
--   update public.profiles set role = 'director' where id = 'YOUR-AUTH-USER-UUID';
