-- 018: native forms (replaces Typeform). Numbered 018 because 015–017 were
-- applied on the live project outside this repo.
--
-- `forms` holds the definition a director edits in /portal/forms: questions
-- live in a jsonb array (see src/lib/forms.ts for the shape), so adding or
-- reordering a question is a data change, never a code change or migration.
-- `form_responses` holds one row per submission.
--
-- Writes go through API routes: the public submit route uses the service-role
-- client after validating every answer server-side, and the portal builder
-- routes check for a director first. RLS below is defense in depth, matching
-- the `registrations` pattern from 006.

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  title text not null,
  description text,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  closes_at timestamptz,
  -- Links the form to an event in src/lib/events-catalog.ts. When set, each
  -- submission also creates a `registrations` row and (for paid events)
  -- starts Stripe Checkout, using the same server-side pricing as /api/register.
  event_slug text,
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists forms_set_updated_at on public.forms;
create trigger forms_set_updated_at
  before update on public.forms
  for each row execute function public.set_updated_at();

create table if not exists public.form_responses (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms(id) on delete cascade,
  created_at timestamptz not null default now(),
  answers jsonb not null default '{}'::jsonb,
  -- Pulled out of `answers` for search, dedupe and emails.
  name text,
  email text,
  registration_id uuid references public.registrations(id) on delete set null,
  -- Snapshot of the question labels at submit time, so the response still
  -- reads correctly after someone edits or deletes a question.
  question_labels jsonb,
  user_agent text,
  referrer text
);

create index if not exists form_responses_form_idx on public.form_responses (form_id, created_at desc);
create index if not exists form_responses_email_idx on public.form_responses (email);
create index if not exists form_responses_registration_idx on public.form_responses (registration_id);

alter table public.forms enable row level security;
alter table public.form_responses enable row level security;

-- Anyone can read an open form's definition (it is what the public page renders).
drop policy if exists "forms public read open" on public.forms;
create policy "forms public read open" on public.forms
  for select using (status = 'open');

drop policy if exists "forms director all" on public.forms;
create policy "forms director all" on public.forms
  for all using (public.is_director()) with check (public.is_director());

-- Responses: directors only. No anon insert policy on purpose; see header.
drop policy if exists "form responses director read" on public.form_responses;
create policy "form responses director read" on public.form_responses
  for select using (public.is_director());

drop policy if exists "form responses director delete" on public.form_responses;
create policy "form responses director delete" on public.form_responses
  for delete using (public.is_director());

-- ── Starter forms: the two event registrations that used to live in Typeform.
-- Rebuilt from the site's original forms. Both events are linked to the
-- catalog, so pricing, tiers, discount codes and Stripe all still apply.
-- `on conflict do nothing` keeps any edits made in the portal.

insert into public.forms (slug, title, description, status, closes_at, event_slug, questions, settings)
values (
  'west-coast-retreat-2026',
  'West Coast SSA Leadership Retreat registration',
  'One day of workshops and sangat for SSA board members. Space is limited to 30.',
  'closed',
  '2026-09-29T07:00:00Z',
  'west-coast-retreat-2026',
  $json$[
    {"id":"name","type":"short_text","label":"What's your full name?","required":true,"mapTo":"name","placeholder":"Your name"},
    {"id":"email","type":"email","label":"What's your email address?","required":true,"mapTo":"email","placeholder":"you@school.edu"},
    {"id":"phone","type":"phone","label":"And your phone number?","required":true,"mapTo":"phone","placeholder":"(555) 555-5555"},
    {"id":"ssa","type":"dropdown","label":"Which SSA are you a member of?","required":true,"optionsPreset":"schools","allowOther":true,"mapTo":"school"},
    {"id":"position","type":"short_text","label":"What position do you hold in your SSA?","required":true,"placeholder":"e.g. President, Treasurer"},
    {"id":"emergency_name","type":"short_text","label":"Emergency contact name","required":true,"mapTo":"emergencyContactName"},
    {"id":"emergency_phone","type":"phone","label":"Emergency contact phone number","required":true,"mapTo":"emergencyContactPhone"},
    {"id":"goals","type":"long_text","label":"What do you hope to get out of the retreat?","required":false},
    {"id":"dietary","type":"long_text","label":"Any dietary restrictions or allergies?","help":"Write \"None\" if not.","required":true,"mapTo":"dietaryOther"},
    {"id":"carpool","type":"single","label":"Do you need a ride, or can you offer one?","required":true,"options":["I need a ride","I can offer a ride","Neither, I'll get there myself"]},
    {"id":"carpool_area","type":"short_text","label":"What area are you coming from?","required":true,"showIf":{"questionId":"carpool","equals":["I need a ride","I can offer a ride"]}},
    {"id":"media_consent","type":"consent","label":"I agree to the media consent & liability waiver on this page.","required":true,"mapTo":"mediaConsent"}
  ]$json$::jsonb,
  '{"submitLabel":"Register","thankYouTitle":"You''re registered.","thankYouMessage":"We''ll email you the details before the retreat.","sendConfirmation":true,"notifyEmails":[]}'::jsonb
)
on conflict (slug) do nothing;

insert into public.forms (slug, title, description, status, closes_at, event_slug, questions, settings)
values (
  'west-coast-conference-2026',
  'West Coast Conference registration',
  'USM''s West Coast conference at USC: speakers, workshops and sangat from across the network.',
  'closed',
  '2026-10-25T07:00:00Z',
  'west-coast-conference-2026',
  $json$[
    {"id":"name","type":"short_text","label":"What's your full name?","required":true,"mapTo":"name","placeholder":"Your name"},
    {"id":"email","type":"email","label":"What's your email address?","required":true,"mapTo":"email","placeholder":"you@school.edu"},
    {"id":"gender","type":"single","label":"Gender","required":true,"options":["Male","Female","Non-binary","Prefer not to say"],"mapTo":"gender"},
    {"id":"birthday","type":"date","label":"When's your birthday?","required":true,"mapTo":"birthday"},
    {"id":"phone","type":"phone","label":"Cell phone","required":true,"mapTo":"phone"},
    {"id":"home_address","type":"short_text","label":"Home address","required":true,"placeholder":"Street, city, state, ZIP","mapTo":"homeAddress"},
    {"id":"student_status","type":"single","label":"Student status","required":true,"options":["Undergrad","Grad","Alumni"],"mapTo":"studentStatus"},
    {"id":"school","type":"dropdown","label":"What school do you currently attend?","required":true,"optionsPreset":"schools","allowOther":true,"mapTo":"school"},
    {"id":"major","type":"dropdown","label":"What is your major or profession?","required":true,"optionsPreset":"majors","allowOther":true,"mapTo":"majorProfession"},
    {"id":"linkedin","type":"url","label":"LinkedIn profile","required":false,"placeholder":"https://linkedin.com/in/...","mapTo":"linkedinUrl"},
    {"id":"attended_before","type":"yes_no","label":"Have you been to a USM event before?","required":true,"mapTo":"attendedBefore"},
    {"id":"dietary","type":"multi","label":"Any dietary restrictions?","help":"All food provided is eggless and vegetarian. Skip if none.","required":false,"options":["Gluten free","Dairy free","Nut allergy"],"allowOther":true,"mapTo":"dietary"},
    {"id":"emergency_section","type":"statement","label":"Emergency contact","help":"Who should we call if something comes up?"},
    {"id":"emergency_name","type":"short_text","label":"Emergency contact name","required":true,"mapTo":"emergencyContactName"},
    {"id":"emergency_relation","type":"short_text","label":"Their relation to you","required":true,"placeholder":"e.g. Mother, Roommate","mapTo":"emergencyContactRelation"},
    {"id":"emergency_phone","type":"phone","label":"Emergency contact phone number","required":true,"mapTo":"emergencyContactPhone"},
    {"id":"needs_housing","type":"yes_no","label":"Do you need housing?","help":"Choosing no gives you the lower No Hotel ticket price.","required":true,"mapTo":"needsHousing"},
    {"id":"roommates","type":"long_text","label":"Preferred roommates (up to 3)","help":"One name per line. They must also request you.","required":false,"showIf":{"questionId":"needs_housing","equals":["yes"]},"mapTo":"roommateRequests"},
    {"id":"promo_code","type":"short_text","label":"Discount code","help":"Optional.","required":false,"placeholder":"e.g. USC26","mapTo":"promoCode"},
    {"id":"media_consent","type":"consent","label":"I agree to the media consent & liability waiver on this page.","required":true,"mapTo":"mediaConsent"},
    {"id":"photo_consent","type":"consent","label":"I grant permission for USM to use photography from this event in future marketing materials.","required":true,"mapTo":"photoConsent"},
    {"id":"liability","type":"consent","label":"I have read and accept the acknowledgment of risk & waiver of liability.","required":true,"mapTo":"liabilityAccepted"}
  ]$json$::jsonb,
  '{"submitLabel":"Continue to payment","thankYouTitle":"You''re registered.","thankYouMessage":"See you at USC!","sendConfirmation":true,"notifyEmails":[]}'::jsonb
)
on conflict (slug) do nothing;
