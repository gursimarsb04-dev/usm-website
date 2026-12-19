-- ============================================================
-- 015: let the public API read the chapter columns added in 012/013
-- ============================================================
-- 002/009 use column-level grants on ssas (so `pin` stays hidden). Columns
-- added later are not covered, so anon queries that select or filter on them
-- (SSA_PUBLIC_COLUMNS, `.eq('is_current', true)`) failed with "permission
-- denied" and the site fell back to the static roster.
--
-- None of these are sensitive: currency flags and whether leader names are
-- confirmed. Leader names themselves stay hidden (see 014).
-- ============================================================

grant select (is_current, year, network_status, leaders_confirmed)
  on public.ssas to anon, authenticated;

notify pgrst, 'reload schema';
