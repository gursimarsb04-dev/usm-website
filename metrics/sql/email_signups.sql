create or replace view public.metric_email_signups as
  with s as (
    select split_part(coalesce(nullif(trim(source), ''), 'unknown'), ':', 1) as source,
           (created_at at time zone 'America/New_York')::date as day
      from public.newsletter_subscribers
     where created_at is not null
  ), months as (
    -- Every month since the first signup (12 at most), so a month with no signups is a real 0.
    select m::date as first_day
      from generate_series(
             greatest(date_trunc('month', (select min(day) from s)::timestamp),
                      date_trunc('month', now() at time zone 'America/New_York') - interval '11 months'),
             date_trunc('month', now() at time zone 'America/New_York'), interval '1 month') m
  ), counts as (
    select 'all'::text as period, '{}'::jsonb as dims, count(*) as n from s
    union all
    select 'all', jsonb_build_object('source', source), count(*) from s group by source
    union all
    select 'last-30d', '{}'::jsonb, count(*) from s where day > (now() at time zone 'America/New_York')::date - 30
    union all
    select 'last-30d', jsonb_build_object('source', source), count(*) from s
     where day > (now() at time zone 'America/New_York')::date - 30 group by source
    union all
    select to_char(m.first_day, 'YYYY-MM'), '{}'::jsonb, count(s.day)
      from months m left join s on date_trunc('month', s.day) = m.first_day group by m.first_day
    union all
    select to_char(m.first_day, 'YYYY-MM'), jsonb_build_object('source', s.source), count(*)
      from months m join s on date_trunc('month', s.day) = m.first_day group by m.first_day, s.source
  )
  select period, dims, n::numeric as value,
         jsonb_build_object('table', 'newsletter_subscribers', 'source', 'Website signup forms') as source_ref
    from counts;
