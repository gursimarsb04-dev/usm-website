create or replace view public.metric_gap_events_no_attendance as
  with gaps as (
    select e.id as event_id, e.ssa_id
      from public.events e
     where e.starts_at < now() and e.starts_at >= now() - interval '180 days'
       and e.attendance_count is null
       and coalesce(e.status, 'approved') <> 'rejected'
  )
  select 'last-180d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'events', 'column', 'attendance_count', 'window_days', 180) as source_ref
    from gaps
  union all
  select 'last-180d', jsonb_build_object('event_id', event_id), 1::numeric,
         jsonb_build_object('table', 'events', 'id', event_id, 'ssa_id', ssa_id)
    from gaps;
