create or replace view public.metric_grants_by_stage as
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants') as source_ref
    from public.grants where not is_example
  union all
  select 'all', jsonb_build_object('stage', stage), count(*)::numeric,
         jsonb_build_object('table', 'grants')
    from public.grants where not is_example
   group by stage;
