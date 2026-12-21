-- Whole-list segments only (no tag). sum() of no rows is null, which shows as
-- "unavailable" rather than a misleading 0 until the Mailchimp sync fills it.
create or replace view public.metric_mailchimp_list_size as
  select 'all'::text as period, '{}'::jsonb as dims, sum(subscriber_count)::numeric as value,
         jsonb_build_object('table', 'email_list_segments',
                            'lists', count(distinct mailchimp_list_id)) as source_ref
    from public.email_list_segments
   where mailchimp_list_id is not null and mailchimp_tag is null and not is_example;
