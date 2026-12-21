create or replace view public.metric_open_form_submissions as
  with forms as (
    select 'support_requests'::text as form, count(*) as n from public.support_requests where status = 'new'
    union all select 'ssa_applications', count(*) from public.ssa_applications where status = 'new'
    union all select 'network_signups', count(*) from public.network_signups where status = 'new'
    union all select 'program_interest', count(*) from public.program_interest where status = 'new'
    union all select 'affiliation_requests', count(*) from public.affiliation_requests where status = 'pending'
  )
  select 'all'::text as period, '{}'::jsonb as dims, sum(n)::numeric as value,
         jsonb_build_object('tables', jsonb_agg(form)) as source_ref
    from forms
  union all
  select 'all', jsonb_build_object('form', form), n::numeric, jsonb_build_object('table', form)
    from forms;
