create or replace view public.metric_chapter_health as
  with base as (
    select s.id as ssa_id,
           (select count(*) from public.events e
             where e.ssa_id = s.id and e.starts_at >= now() - interval '90 days' and e.starts_at <= now()
               and coalesce(e.status, 'approved') <> 'rejected') as events_90d,
           (select w.member_count from public.wrapped_submissions w
             where w.ssa_id = s.id and w.member_count is not null
             order by w.school_year desc limit 1) as member_count,
           (select count(*) from public.support_requests r where r.ssa_id = s.id) as help_total,
           (select count(*) from public.support_requests r where r.ssa_id = s.id and r.status <> 'new') as help_handled
      from public.ssas s
     where coalesce(s.is_current, true)
  ), parts as (
    select ssa_id, events_90d, member_count, help_total, help_handled,
           least(events_90d / 3.0, 1) * 40 as p_events,
           case when member_count is null then null else least(member_count / 25.0, 1) * 30 end as p_members,
           case when help_total > 0 then least(help_handled::numeric / help_total, 1) * 30 end as p_resp
      from base
  ), scored as (
    select *, 40 + case when p_members is null then 0 else 30 end + case when p_resp is null then 0 else 30 end as available,
           p_events + coalesce(p_members, 0) + coalesce(p_resp, 0) as earned
      from parts
  )
  select 'last-90d'::text as period, jsonb_build_object('ssa_id', ssa_id::text) as dims,
         round(earned / available * 100)::numeric as value,
         jsonb_build_object('tables', jsonb_build_array('events', 'wrapped_submissions', 'support_requests'),
                            'events_90d', events_90d, 'member_count', member_count,
                            'help_total', help_total, 'help_handled', help_handled, 'coverage', available) as source_ref
    from scored
  union all
  select 'last-90d', '{}'::jsonb, round(avg(earned / available * 100))::numeric,
         jsonb_build_object('chapters', count(*), 'rule', 'average of chapter scores; docs/SSA_HEALTH.md')
    from scored;
