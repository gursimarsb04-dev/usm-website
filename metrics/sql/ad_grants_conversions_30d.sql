create or replace view public.metric_ad_grants_conversions_30d as
  select 'last-30d'::text as period, '{}'::jsonb as dims, conversions::numeric as value,
         jsonb_build_object('table', 'ad_grants_metrics', 'source', source, 'as_of', as_of,
                            'rule', '30 days ending ' || to_char(period_end, 'FMMon FMDD, YYYY')) as source_ref
    from public.ad_grants_metrics
   where org_id = public.usm_org_id() and kind = 'rolling_30d' and conversions is not null
   order by period_end desc limit 1;
