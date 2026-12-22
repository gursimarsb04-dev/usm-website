create or replace view public.metric_donations_by_month as
  select to_char(date_trunc('month', g.gift_date), 'YYYY-MM') as period, '{}'::jsonb as dims,
         sum(g.amount)::numeric as value,
         jsonb_build_object('table', 'gifts', 'gifts', count(*)) as source_ref
    from public.gifts g
   where not g.is_example and g.gift_date >= (date_trunc('month', current_date) - interval '23 months')::date
   group by 1;
