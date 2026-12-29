-- Owner-configurable display limits for independently selected public sections.
alter table public.project_settings
  add column public_display_limits jsonb not null default '{"recent":5,"completed":10,"inProgress":10,"next":5,"milestones":5,"timeline":10}'::jsonb,
  add constraint project_settings_public_display_limits_valid check (
    jsonb_typeof(public_display_limits) = 'object'
    and public_display_limits ?& array['recent','completed','inProgress','next','milestones','timeline']
    and public_display_limits - array['recent','completed','inProgress','next','milestones','timeline'] = '{}'::jsonb
    and public_display_limits->>'recent' in ('5','10','20','all')
    and public_display_limits->>'completed' in ('5','10','20','all')
    and public_display_limits->>'inProgress' in ('5','10','20','all')
    and public_display_limits->>'next' in ('5','10','20','all')
    and public_display_limits->>'milestones' in ('5','10','20','all')
    and public_display_limits->>'timeline' in ('5','10','20','all')
  );

-- Keep the public projection restricted to published, management-visible,
-- non-Test content. The settings JSON contains only public presentation limits.
create or replace view public.published_project_report with (security_barrier = true) as
select
  s.project_title, s.overall_status, s.reporting_level, s.progress_mode,
  case when s.progress_mode = 'manual' then s.manual_progress else null end as manual_progress,
  s.visible_sections, s.show_last_updated, s.accent_color,
  case
    when s.show_dates and s.show_times then s.updated_at
    when s.show_dates then ((s.updated_at at time zone 'Europe/London')::date)::timestamp at time zone 'Europe/London'
    else null
  end as settings_updated_at,
  u.id, u.title, u.summary, u.why_it_matters, u.category, u.status,
  u.featured, u.priority, u.display_order,
  case
    when (u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates))
      and (u.time_visibility = 'show' or (u.time_visibility = 'inherit' and s.show_times)) then u.created_at
    when u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates) then ((u.created_at at time zone 'Europe/London')::date)::timestamp at time zone 'Europe/London'
    else null
  end as created_at,
  case when u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates) then u.completed_at else null end as completed_at,
  case
    when (u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates))
      and (u.time_visibility = 'show' or (u.time_visibility = 'inherit' and s.show_times)) then u.published_at
    when u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates) then ((u.published_at at time zone 'Europe/London')::date)::timestamp at time zone 'Europe/London'
    else null
  end as published_at,
  s.show_dates, s.show_times,
  case when u.date_visibility = 'show' or (u.date_visibility = 'inherit' and s.show_dates)
    then case when u.status = 'completed' and u.completed_at is not null then u.completed_at
      else coalesce((u.published_at at time zone 'Europe/London')::date, (u.created_at at time zone 'Europe/London')::date) end
    else null end as display_date,
  case when u.time_visibility = 'show' or (u.time_visibility = 'inherit' and s.show_times)
    then case when u.status = 'completed' then u.completed_time
      else coalesce((u.published_at at time zone 'Europe/London')::time, (u.created_at at time zone 'Europe/London')::time) end
    else null end as display_time,
  case when s.show_times then (s.updated_at at time zone 'Europe/London')::time else null end as settings_updated_time,
  case when s.show_dates then (s.updated_at at time zone 'Europe/London')::date else null end as settings_date,
  s.public_display_limits
from public.project_settings s
left join public.project_updates u
  on u.workflow_state = 'published'
  and u.visibility = 'management'
  and u.source_type is distinct from 'test'
where s.id = true;

revoke all on public.published_project_report from public, anon, authenticated;
grant select on public.published_project_report to anon, authenticated;
