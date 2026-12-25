-- 030: "closed" state for catalog events whose registration/applications have closed before the event.
alter table public.events add column if not exists closed_note text;
update public.events
   set closed_note = 'Applications closed December 24.',
       blurb = 'The Sikh hackathon returns to UC Berkeley for a second year. Applications closed December 24. Follow along on Instagram during the weekend.'
 where slug = '13hacks-2027' and status = 'approved';
