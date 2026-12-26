-- Apply only after 001_reporting_platform.sql, and only in the dedicated Reports project.
alter table public.project_updates
  add column if not exists external_event_id text,
  add column if not exists source_repository text,
  add column if not exists source_reference text;

create unique index if not exists project_updates_external_event_id_uidx
  on public.project_updates (external_event_id) where external_event_id is not null;

alter table public.project_updates drop constraint if exists project_updates_status_check;
alter table public.project_updates add constraint project_updates_status_check
  check (status in ('completed','in_progress','next','waiting'));

create or replace function public.ingest_reporting_draft(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_id text := payload ->> 'external_event_id';
  saved_id uuid;
  inserted boolean;
begin
  if payload is null or jsonb_typeof(payload) is distinct from 'object'
    or event_id is null or length(event_id) not between 3 and 120
    or length(trim(coalesce(payload ->> 'title',''))) not between 3 and 140
    or length(trim(coalesce(payload ->> 'summary',''))) not between 8 and 500
    or length(trim(coalesce(payload ->> 'why_it_matters',''))) not between 8 and 500
    or payload ->> 'category' is null
    or payload ->> 'category' not in ('Customer Experience','Security & Reliability','Staff Operations','Mechanic Operations','Monitoring','Platform Improvements','Payments')
    or payload ->> 'status' is null
    or payload ->> 'status' not in ('completed','in_progress','next','waiting')
    or (payload ->> 'status' = 'completed' and nullif(payload ->> 'completed_at','') is null)
    or length(coalesce(payload ->> 'source_repository','')) not between 3 and 200
    or length(coalesce(payload ->> 'source_reference','')) not between 1 and 180 then
    raise exception using errcode = '22023', message = 'invalid report draft';
  end if;

  insert into public.project_updates (
    title, summary, why_it_matters, category, status, workflow_state, visibility,
    completed_at, external_event_id, source_repository, source_reference
  ) values (
    trim(payload ->> 'title'), trim(payload ->> 'summary'), trim(payload ->> 'why_it_matters'),
    payload ->> 'category', payload ->> 'status', 'pending_approval', 'management',
    case when payload ->> 'status' = 'completed' then (payload ->> 'completed_at')::date else null end,
    event_id, payload ->> 'source_repository', payload ->> 'source_reference'
  )
  on conflict (external_event_id) where external_event_id is not null
  do update set
    title = excluded.title,
    summary = excluded.summary,
    why_it_matters = excluded.why_it_matters,
    category = excluded.category,
    status = excluded.status,
    completed_at = excluded.completed_at,
    source_repository = excluded.source_repository,
    source_reference = excluded.source_reference,
    workflow_state = 'pending_approval',
    published_at = null,
    updated_at = now()
  where public.project_updates.workflow_state in ('draft','pending_approval')
  returning id, (xmax = 0) into saved_id, inserted;

  if saved_id is null then
    return jsonb_build_object('status','protected');
  end if;
  return jsonb_build_object('status', case when inserted then 'created' else 'updated' end, 'id', saved_id);
end;
$$;

revoke all on function public.ingest_reporting_draft(jsonb) from public, anon, authenticated;
grant execute on function public.ingest_reporting_draft(jsonb) to service_role;

-- The existing explicit public views intentionally do not project source metadata or internal_notes.
