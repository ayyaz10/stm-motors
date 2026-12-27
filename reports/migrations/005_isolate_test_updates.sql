-- Apply after migrations 001-004 in the dedicated STM Reports project only.
-- Explicit automation test IDs use the reports-test- prefix. No ordinary
-- GitHub-ingested event is classified as Test.

alter table public.project_updates
  drop constraint if exists project_updates_source_type_check,
  drop constraint if exists project_updates_ingested_source_is_automated_check;

-- Reclassify the one known validation event before installing the stricter
-- provenance constraint. The previous migration classifies all provenance as
-- Automated, so adding the Test rule first would reject this existing row.
update public.project_updates
set source_type = 'test', workflow_state = 'archived', published_at = null, updated_at = now()
where external_event_id = 'reports-test-001';

alter table public.project_updates
  add constraint project_updates_source_type_check
    check (source_type in ('historical','automated','manual','test')),
  add constraint project_updates_ingested_source_classification_check
    check (case
      when source_type = 'test' then coalesce(external_event_id like 'reports-test-%', false)
      when external_event_id like 'reports-test-%' then coalesce(source_type = 'test', false)
      when external_event_id is not null or source_repository is not null or source_reference is not null
        then coalesce(source_type = 'automated', false)
      else true
    end);

create or replace function public.set_reporting_update_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.external_event_id like 'reports-test-%' then
    new.source_type := 'test';
  elsif new.external_event_id is not null
    or new.source_repository is not null
    or new.source_reference is not null then
    new.source_type := 'automated';
  end if;
  return new;
end;
$$;

-- The trigger classifies future explicit test-prefix events without changing
-- any historical/manual records or ordinary automated development updates.

-- Test updates are excluded by the database view even if their workflow state
-- is later changed to published. The public projection remains unchanged.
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
left join public.project_updates u
  on u.workflow_state = 'published'
  and u.visibility = 'management'
  and u.source_type is distinct from 'test'
where s.id = true;

revoke all on public.published_project_report from public, anon, authenticated;
grant select on public.published_project_report to anon, authenticated;
