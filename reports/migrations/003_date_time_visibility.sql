-- Apply after 001_reporting_platform.sql and 002_draft_ingest.sql,
-- only in the dedicated STM Reports Supabase project.

alter table public.project_settings
  add column if not exists show_dates boolean not null default true,
  add column if not exists show_times boolean not null default false;

alter table public.project_updates
  add column if not exists completed_time time,
  add column if not exists date_visibility text not null default 'inherit'
    check (date_visibility in ('inherit','show','hide')),
  add column if not exists time_visibility text not null default 'inherit'
    check (time_visibility in ('inherit','show','hide'));

alter table public.project_milestones
  add column if not exists date_visibility text not null default 'inherit'
    check (date_visibility in ('inherit','show','hide'));

-- Keep the existing view columns and types stable while masking timestamp
-- components independently. The appended columns provide pre-filtered public
-- values for compact presentation; owner reads use the protected base tables.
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
  case when s.show_dates then (s.updated_at at time zone 'Europe/London')::date else null end as settings_date
from public.project_settings s
left join public.project_updates u on u.workflow_state = 'published' and u.visibility = 'management'
where s.id = true;
grant select on public.published_project_report to anon, authenticated;

create or replace view public.published_project_milestones with (security_barrier = true) as
select
  m.id, m.title, m.description, m.status,
  case when m.date_visibility = 'show' or (m.date_visibility = 'inherit' and s.show_dates) then m.target_date else null end as target_date,
  case when m.date_visibility = 'show' or (m.date_visibility = 'inherit' and s.show_dates) then m.completed_at else null end as completed_at,
  m.display_order,
  case when m.date_visibility = 'show' or (m.date_visibility = 'inherit' and s.show_dates)
    then coalesce(m.completed_at, m.target_date) else null end as display_date
from public.project_milestones m
cross join public.project_settings s
where s.id = true and m.visibility = 'management';
grant select on public.published_project_milestones to anon, authenticated;

create or replace view public.published_project_blockers with (security_barrier = true) as
select
  b.id, b.title, b.explanation, b.category, b.severity, b.status,
  case when s.show_dates and s.show_times then b.created_at
    when s.show_dates then ((b.created_at at time zone 'Europe/London')::date)::timestamp at time zone 'Europe/London' else null end as created_at,
  case when s.show_dates then b.resolved_at else null end as resolved_at
from public.project_blockers b
cross join public.project_settings s
where s.id = true and b.approved_for_management and b.visibility = 'management' and b.status <> 'resolved';
grant select on public.published_project_blockers to anon, authenticated;

revoke all on public.published_project_report, public.published_project_milestones, public.published_project_blockers from public, anon, authenticated;
grant select on public.published_project_report, public.published_project_milestones, public.published_project_blockers to anon, authenticated;
