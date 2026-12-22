create or replace view public.metric_gap_chapters_no_contact as
  with gaps as (
    select s.id as ssa_id
      from public.ssas s
     where coalesce(s.is_current, true)
       and not exists (select 1 from public.events e
                        where e.ssa_id = s.id and e.starts_at >= now() - interval '90 days')
       and not exists (select 1 from public.support_requests r
                        where r.ssa_id = s.id and r.created_at >= now() - interval '90 days')
       and not exists (select 1 from public.activity a
                        where a.ssa_id = s.id and a.created_at >= now() - interval '90 days')
  )
  select 'last-90d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('tables', jsonb_build_array('ssas', 'events', 'support_requests', 'activity'),
                            'window_days', 90) as source_ref
    from gaps
  union all
  select 'last-90d', jsonb_build_object('ssa_id', ssa_id), 1::numeric,
         jsonb_build_object('table', 'ssas', 'id', ssa_id)
    from gaps;
