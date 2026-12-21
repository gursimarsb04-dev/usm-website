-- 021: the unified approvals queue.
create temp table t (k text primary key, id uuid);
grant all on t to authenticated;

-- ── site_edit: propose (sevadaar) → approve (director) → revert ─────────────
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into t select 'edit1', (public.request_site_edit('about', 'timeline',
  '[{"when": "2014", "what": "Founded."}]'::jsonb, false)).id;
reset role;

select pg_temp.ok((select status = 'pending' and reviewer_role = 'director' and kind = 'site_edit'
                     and diff -> 'before' = (select content from public.site_sections where page_slug = 'about' and section_key = 'timeline')
                     and expires_at > now()
                   from public.approvals where id = (select id from t where k = 'edit1')),
  'site edit is pending, director-reviewed, with the current content as before');

create temp table seed as
  select content from public.site_sections where page_slug = 'about' and section_key = 'timeline';

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from t where k = 'edit1'), 'approve');
reset role;

select pg_temp.ok((select content = '[{"when": "2014", "what": "Founded."}]'::jsonb
                   from public.site_sections where page_slug = 'about' and section_key = 'timeline'),
  'approve wrote site_sections');
select pg_temp.ok((select status = 'applied' and applied_ref -> 'paths' = '["/about"]'::jsonb
                          and decided_by = 'd0000000-0000-4000-8000-000000000001'
                   from public.approvals where id = (select id from t where k = 'edit1')),
  'approval is applied, with /about to revalidate');

-- Approving twice is a no-op, not an error.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from t where k = 'edit1'), 'approve');
select public.revert_approval((select id from t where k = 'edit1'));
reset role;

select pg_temp.ok((select s.content = seed.content from public.site_sections s, seed
                   where s.page_slug = 'about' and s.section_key = 'timeline'),
  'revert restored the exact seeded timeline');
select pg_temp.ok((select status = 'reverted' and applied_ref ? 'reverted_at'
                   from public.approvals where id = (select id from t where k = 'edit1')),
  'approval is reverted');

-- A brand-new section: revert deletes it again.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into t select 'edit2', (public.request_site_edit('home', 'banner', '{"text": "Hello"}'::jsonb, false)).id;
select public.decide_approval((select id from t where k = 'edit2'), 'approve');
reset role;
select pg_temp.ok(exists (select 1 from public.site_sections where page_slug = 'home' and section_key = 'banner'), 'new section created');
select pg_temp.ok((select applied_ref -> 'paths' = '["/"]'::jsonb from public.approvals where id = (select id from t where k = 'edit2')),
  'home edits revalidate /');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.revert_approval((select id from t where k = 'edit2'));
reset role;
select pg_temp.ok(not exists (select 1 from public.site_sections where page_slug = 'home' and section_key = 'banner'), 'revert removed the new section');

-- Reject leaves the site alone.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into t select 'edit3', (public.request_site_edit('home', 'stats', '[]'::jsonb, false)).id;
select public.decide_approval((select id from t where k = 'edit3'), 'reject');
reset role;
select pg_temp.ok((select jsonb_array_length(content) = 4 from public.site_sections where page_slug = 'home' and section_key = 'stats'),
  'rejected edit did not change home stats');

-- ── Sikhi gate on site edits ───────────────────────────────────────────────
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
insert into t select 'sikhi1', (public.request_site_edit('about', 'mission',
  '{"text": "Gurbani at the center of everything we do."}'::jsonb, false)).id;
insert into t select 'sikhi2', (public.request_site_edit('about', 'timeline', '[]'::jsonb, true)).id;
reset role;
select pg_temp.ok((select reviewer_role = 'sikhi' from public.approvals where id = (select id from t where k = 'sikhi1')),
  'Gurbani text needs Sikhi review');
select pg_temp.ok((select reviewer_role = 'sikhi' from public.approvals where id = (select id from t where k = 'sikhi2')),
  'the requester can ask for Sikhi review');

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin
  perform public.decide_approval((select id from t where k = 'sikhi1'), 'approve');
  raise exception 'director approved Sikhi content without sign-off';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.sikhi_signoff((select id from t where k = 'sikhi1'));
  raise exception 'a director who is not a named reviewer signed off';
exception when insufficient_privilege then null;
end $$;
reset role;

select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.sikhi_signoff((select id from t where k = 'sikhi1'));
reset role;

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from t where k = 'sikhi1'), 'approve');
reset role;
select pg_temp.ok((select content ->> 'text' like 'Gurbani at the center%' from public.site_sections
                   where page_slug = 'about' and section_key = 'mission'),
  'signed-off Sikhi edit applied');

-- ── content_changes mirror (old portal queue) ──────────────────────────────
insert into public.page_sections (slug, page_path, heading) values ('test-hero', '/', 'Old heading');
insert into public.content_changes (table_name, row_id, field_name, before_json, after_json, source, status)
select 'page_sections', id, 'heading', '"Old heading"', '"New heading"', 'ai', 'pending'
  from public.page_sections where slug = 'test-hero'
returning id as cc1 \gset

select pg_temp.ok((select status = 'pending' and kind = 'content_change' and reviewer_role = 'director'
                   from public.approvals where target_ref ->> 'id' = :'cc1'),
  'new content change appears in approvals');

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from public.approvals where target_ref ->> 'id' = :'cc1'), 'approve');
reset role;

select pg_temp.ok((select heading = 'New heading' from public.page_sections where slug = 'test-hero'),
  'approving via the queue applied the content change');
select pg_temp.ok((select status = 'applied' from public.content_changes where id = :'cc1'), 'content_changes row applied');
select pg_temp.ok((select status = 'applied' from public.approvals where target_ref ->> 'id' = :'cc1'), 'mirror applied');

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.revert_approval((select id from public.approvals where target_ref ->> 'id' = :'cc1'));
reset role;
select pg_temp.ok((select heading = 'Old heading' from public.page_sections where slug = 'test-hero'), 'revert via queue');
select pg_temp.ok((select status = 'reverted' from public.approvals where target_ref ->> 'id' = :'cc1'), 'mirror reverted');

-- The old path (portal route → apply_content_change) still works and is mirrored.
insert into public.content_changes (table_name, row_id, field_name, before_json, after_json, source, status)
select 'page_sections', id, 'body', 'null', '"Body text"', 'human', 'pending'
  from public.page_sections where slug = 'test-hero'
returning id as cc2 \gset
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.apply_content_change(:'cc2');
reset role;
select pg_temp.ok((select body = 'Body text' from public.page_sections where slug = 'test-hero'), 'old apply path unchanged');
select pg_temp.ok((select status = 'applied' from public.approvals where target_ref ->> 'id' = :'cc2'), 'old apply path mirrored');

-- Sikhi gate also guards the old apply path.
insert into public.content_changes (table_name, row_id, field_name, before_json, after_json, source, status)
select 'page_sections', id, 'body', '"Body text"', '"A shabad from Gurbani"', 'ai', 'pending'
  from public.page_sections where slug = 'test-hero'
returning id as cc3 \gset
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin
  perform public.apply_content_change((select id from public.content_changes where after_json::text like '%shabad%'));
  raise exception 'apply_content_change skipped the Sikhi gate';
exception when insufficient_privilege then null;
end $$;
reset role;
select pg_temp.ok((select body = 'Body text' from public.page_sections where slug = 'test-hero'), 'gated change did not touch the page');

-- ── staged_website_updates mirror (Slack queue) ────────────────────────────
insert into public.staged_website_updates (page, section, summary, current_copy, proposed_copy, requested_by)
values ('/events', 'hero', 'Fix date', 'Old copy', 'New copy', 'slack:U1')
returning id as su1 \gset
select pg_temp.ok((select status = 'pending' and kind = 'staged_update' and requested_by = 'slack:U1'
                   from public.approvals where target_ref ->> 'id' = :'su1'),
  'staged update appears in approvals');

-- What the Slack "Approve & Queue" button does, unchanged.
update public.staged_website_updates set status = 'approved_queued', approved_by = 'U9', approved_at = now() where id = :'su1';
select pg_temp.ok((select status = 'approved' and decided_by = 'U9' from public.approvals where target_ref ->> 'id' = :'su1'),
  'Slack approval mirrored');

-- Portal reject → edit_requested.
insert into public.staged_website_updates (page, section, summary, proposed_copy)
values ('/about', 'intro', 'Reword', 'Other copy') returning id as su2 \gset
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.decide_approval((select id from public.approvals where target_ref ->> 'id' = :'su2'), 'reject');
reset role;
select pg_temp.ok((select status = 'edit_requested' from public.staged_website_updates where id = :'su2'), 'reject maps to edit_requested');

-- Sikhi-flagged staged update cannot be published until signed off.
insert into public.staged_website_updates (page, section, summary, proposed_copy, review_flags, status, target_table, target_slug)
values ('/events', 'kirtan', 'Add darbar', 'Evening darbar', '["Sikhi review required"]', 'approved_queued', 'announcements', 'x')
returning id as su3 \gset
select pg_temp.ok((select reviewer_role = 'sikhi' from public.approvals where target_ref ->> 'id' = :'su3'), 'review flag sets Sikhi review');
do $$ begin
  update public.staged_website_updates set status = 'published' where summary = 'Add darbar';
  raise exception 'published Sikhi content without sign-off';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.approvals where reviewer_role = 'sikhi') >= 1,
  'a named Sikhi reviewer can see what waits on them');
-- Queued by Slack already; sign-off still allowed, and it releases the gate.
select public.sikhi_signoff((select id from public.approvals where payload ->> 'summary' = 'Add darbar'));
reset role;
update public.staged_website_updates set status = 'published' where id = :'su3';
select pg_temp.ok((select status = 'applied' from public.approvals where target_ref ->> 'id' = :'su3'),
  'signed-off staged update published and mirrored as applied');

-- A plain sevadaar who is not a reviewer sees none of it.
select set_config('request.jwt.claim.sub', '50000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select pg_temp.ok((select count(*) from public.approvals where reviewer_role = 'sikhi'
                     and requested_by_profile is distinct from auth.uid()) = 0,
  'non-reviewers do not see other people''s Sikhi items');
reset role;

-- Backfill: pending items from before 021 are in the queue (none in a fresh DB, so check the shape).
select pg_temp.ok((select count(*) from public.approvals where kind in ('content_change', 'staged_update')
                   and target_ref ->> 'id' is null) = 0, 'every mirrored row points at its source');
