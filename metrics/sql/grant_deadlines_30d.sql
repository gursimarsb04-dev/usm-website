create or replace view public.metric_grant_deadlines_30d as
  select 'next-30d'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants', 'from', current_date, 'to', current_date + 30) as source_ref
    from public.grants
   where not is_example
     and deadline between current_date and current_date + 30
     and stage not in ('submitted', 'awarded', 'declined', 'reporting_due');
