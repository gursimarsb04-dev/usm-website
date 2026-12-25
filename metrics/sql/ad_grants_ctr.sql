create or replace view public.metric_ad_grants_ctr as
  select to_char(period_start, 'YYYY-MM') as period, '{}'::jsonb as dims, ctr as value,
         jsonb_build_object('table', 'ad_grants_metrics', 'source', source, 'as_of', as_of,
                            'rule', to_char(period_start, 'FMMon FMDD') || ' to ' || to_char(period_end, 'FMMon FMDD, YYYY')
                                    || ': ' || clicks || ' clicks / ' || impressions || ' impressions') as source_ref
    from public.ad_grants_metrics
   where org_id = public.usm_org_id() and kind = 'month' and ctr is not null;
