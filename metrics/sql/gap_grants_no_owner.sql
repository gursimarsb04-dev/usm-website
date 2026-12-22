create or replace view public.metric_gap_grants_no_owner as
  with gaps as (
    select g.id as grant_id
      from public.grants g
     where not g.is_example and g.owner_id is null
       and g.stage not in ('awarded', 'declined')
  )
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'grants', 'column', 'owner_id') as source_ref
    from gaps
  union all
  select 'all', jsonb_build_object('grant_id', grant_id), 1::numeric,
         jsonb_build_object('table', 'grants', 'id', grant_id)
    from gaps;
