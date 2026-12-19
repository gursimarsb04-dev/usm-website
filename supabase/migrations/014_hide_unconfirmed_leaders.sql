-- ============================================================
-- 014: keep chapter leader names out of the public API
-- ============================================================
-- 011 gave chapter_page_content a blanket public read (`using (true)`), which
-- exposed the `leaders` JSON (student names) to anyone with the anon key, even
-- while the public page hides them until ssas.leaders_confirmed is true.
--
-- After this migration:
--   anon           reads every column EXCEPT `leaders` (column-level grant)
--   authenticated  reads rows for their own chapter, any chapter whose leaders
--                  are confirmed, or everything when on USM staff
--   directors / service role are unchanged
--
-- Public pages read this table with the anon key and must select explicit
-- columns (not `*`), see src/lib/ssa-page-content-server.ts.
-- ============================================================

-- Column-level: anon can no longer select `leaders`.
revoke select on public.chapter_page_content from anon;
grant select (id, ssa_id, about, join_url, socials, is_example, year, is_current, created_at, updated_at)
  on public.chapter_page_content to anon;

-- Row-level: replace the blanket read with role-specific reads.
drop policy if exists "chapter content public read" on public.chapter_page_content;

drop policy if exists "chapter content anon read" on public.chapter_page_content;
create policy "chapter content anon read" on public.chapter_page_content for select
  to anon
  using (true);

drop policy if exists "chapter content member read" on public.chapter_page_content;
create policy "chapter content member read" on public.chapter_page_content for select
  to authenticated
  using (
    ssa_id = public.my_ssa()
    or public.is_staff()
    or exists (
      select 1 from public.ssas s
      where s.id = chapter_page_content.ssa_id and s.leaders_confirmed
    )
  );

notify pgrst, 'reload schema';
