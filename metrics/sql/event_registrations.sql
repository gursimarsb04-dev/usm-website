create or replace view public.metric_event_registrations as
  with r as (
    select event_slug, payment_status, payment_status in ('paid', 'free') as confirmed,
           (created_at at time zone 'America/New_York')::date as day
      from public.registrations
  ), counts as (
    select 'all'::text as period, '{}'::jsonb as dims, count(*) filter (where confirmed) as n from r
    union all
    select 'last-30d', '{}'::jsonb, count(*) filter (where confirmed) from r
     where day > (now() at time zone 'America/New_York')::date - 30
    union all
    select 'all', jsonb_build_object('event_slug', event_slug), count(*) filter (where confirmed) from r group by event_slug
    union all
    select 'all', jsonb_build_object('payment_status', payment_status), count(*) from r group by payment_status
  )
  select period, dims, n::numeric as value,
         jsonb_build_object('table', 'registrations', 'source', 'Website event registration',
                            'rule', 'confirmed means paid or free; pending is an unfinished checkout') as source_ref
    from counts;
