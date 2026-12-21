create or replace view public.metric_grant_dollars_awarded as
  select 'all'::text as period, '{}'::jsonb as dims,
         coalesce(sum(amount), 0)::numeric as value,
         jsonb_build_object('table', 'grants', 'stages', jsonb_build_array('awarded', 'reporting_due'),
                            'grants_without_amount', count(*) filter (where amount is null)) as source_ref
    from public.grants
   where not is_example and stage in ('awarded', 'reporting_due');
