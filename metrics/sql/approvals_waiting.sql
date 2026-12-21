create or replace view public.metric_approvals_waiting as
  select 'all'::text as period, '{}'::jsonb as dims, count(*)::numeric as value,
         jsonb_build_object('table', 'approvals') as source_ref
    from public.approvals where status = 'pending'
  union all
  select 'all', jsonb_build_object('kind', kind), count(*)::numeric, jsonb_build_object('table', 'approvals')
    from public.approvals where status = 'pending'
   group by kind;
