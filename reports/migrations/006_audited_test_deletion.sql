-- Apply after migrations 001-005 in the dedicated STM Reports project only.
-- Permanent deletion is available only through an owner-checked function and
-- leaves private provenance in a dedicated audit table.

create table public.reporting_test_deletion_audit (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid,
  original_update_id uuid not null,
  title text not null,
  source_type text not null check (source_type = 'test'),
  external_event_id text,
  source_repository text,
  source_reference text,
  original_created_at timestamptz not null,
  deleted_at timestamptz not null default now()
);

alter table public.reporting_test_deletion_audit enable row level security;
create policy reporting_test_deletion_audit_owner_read
  on public.reporting_test_deletion_audit for select to authenticated
  using (public.is_reporting_owner());
create policy reporting_test_deletion_audit_owner_insert
  on public.reporting_test_deletion_audit for insert to authenticated
  with check (public.is_reporting_owner() and actor_id = (select auth.uid()));
revoke all on public.reporting_test_deletion_audit from public, anon, authenticated;
grant select on public.reporting_test_deletion_audit to authenticated;

create or replace function public.delete_reporting_test_updates(update_ids uuid[])
returns table(id uuid, title text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_reporting_owner() then
    raise exception using errcode = '42501', message = 'Reporting owner access required';
  end if;

  return query
  with candidates as materialized (
    select u.id, u.title, u.source_type, u.external_event_id,
      u.source_repository, u.source_reference, u.created_at
    from public.project_updates u
    where u.id = any(coalesce(update_ids, '{}'::uuid[]))
      and u.source_type = 'test'
    for update
  ), logged as (
    insert into public.reporting_test_deletion_audit (
      actor_id, original_update_id, title, source_type, external_event_id,
      source_repository, source_reference, original_created_at
    )
    select (select auth.uid()), c.id, c.title, c.source_type,
      c.external_event_id, c.source_repository, c.source_reference, c.created_at
    from candidates c
    returning original_update_id
  )
  delete from public.project_updates u
  using logged l
  where u.id = l.original_update_id and u.source_type = 'test'
  returning u.id, u.title;
end;
$$;

revoke all on function public.delete_reporting_test_updates(uuid[]) from public, anon;
grant execute on function public.delete_reporting_test_updates(uuid[]) to authenticated;

-- Remove only the known automation validation event after migration 005 has
-- classified and archived it. Other Test events remain available for review.
with deleted as (
  delete from public.project_updates
  where external_event_id = 'reports-test-001' and source_type = 'test'
  returning id, title, source_type, external_event_id, source_repository,
    source_reference, created_at
)
insert into public.reporting_test_deletion_audit (
  actor_id, original_update_id, title, source_type, external_event_id,
  source_repository, source_reference, original_created_at
)
select null, id, title, source_type, external_event_id, source_repository,
  source_reference, created_at
from deleted;
