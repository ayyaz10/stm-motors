-- Apply after 001_reporting_platform.sql, 002_draft_ingest.sql, and
-- 003_date_time_visibility.sql in the dedicated STM Reports project only.
-- Rows with ingest provenance are known automated records. Other legacy rows
-- remain NULL until the owner confirms their origin; dates are not consulted.

alter table public.project_updates
  add column if not exists source_type text
    check (source_type in ('historical','automated','manual'));

update public.project_updates
set source_type = 'automated'
where source_type is null
  and (external_event_id is not null or source_repository is not null or source_reference is not null);

alter table public.project_updates
  add constraint project_updates_ingested_source_is_automated_check
  check (
    (external_event_id is null and source_repository is null and source_reference is null)
    or coalesce(source_type = 'automated', false)
  );

create or replace function public.set_reporting_update_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.external_event_id is not null
    or new.source_repository is not null
    or new.source_reference is not null then
    new.source_type := 'automated';
  end if;
  return new;
end;
$$;

drop trigger if exists set_reporting_update_source on public.project_updates;
create trigger set_reporting_update_source
before insert or update of external_event_id, source_repository, source_reference
on public.project_updates
for each row execute function public.set_reporting_update_source();

-- Source metadata is private owner-control information. The published views
-- remain unchanged and do not project source_type or ingest provenance.
