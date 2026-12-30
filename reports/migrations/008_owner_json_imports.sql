-- Apply after migration 007 in the dedicated STM Reports project only.
-- Adds a transactional owner-only JSON import path. No public view is widened.

alter table public.project_updates
  add column if not exists json_import_batch_id uuid;

alter table public.project_updates
  drop constraint if exists project_updates_ingested_source_classification_check,
  add constraint project_updates_ingested_source_classification_check
    check (case
      when source_type = 'test' then coalesce(external_event_id like 'reports-test-%', false)
      when external_event_id like 'reports-test-%' then coalesce(source_type = 'test', false)
      when json_import_batch_id is not null then source_type is null or source_type in ('historical','automated','manual')
      when external_event_id is not null or source_repository is not null or source_reference is not null
        then coalesce(source_type = 'automated', false)
      else true
    end);

create table if not exists public.reporting_import_batches (
  id uuid primary key default extensions.gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  imported_count integer not null check (imported_count > 0)
);
alter table public.reporting_import_batches enable row level security;
revoke all on public.reporting_import_batches from public, anon, authenticated;
grant select on public.reporting_import_batches to authenticated;
drop policy if exists reporting_owner_reads_import_batches on public.reporting_import_batches;
create policy reporting_owner_reads_import_batches on public.reporting_import_batches
  for select to authenticated using (public.is_reporting_owner() and owner_id = (select auth.uid()));
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'project_updates_json_import_batch_fk' and conrelid = 'public.project_updates'::regclass) then
    alter table public.project_updates
      add constraint project_updates_json_import_batch_fk
      foreign key (json_import_batch_id) references public.reporting_import_batches(id);
  end if;
end;
$$;

create or replace function public.set_reporting_update_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.json_import_batch_id is not null then
    return new;
  end if;
  if new.external_event_id like 'reports-test-%' then
    new.source_type := 'test';
  elsif new.external_event_id is not null or new.source_repository is not null or new.source_reference is not null then
    new.source_type := 'automated';
  end if;
  return new;
end;
$$;

create or replace function public.import_reporting_updates(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  key text;
  allowed_keys text[] := array['title','summary','why_it_matters','category','status','completed_date','completed_time','highlight','featured','display_order','date_visibility','time_visibility','source','notes','external_event_id'];
  categories text[] := array['Customer Experience','Security & Reliability','Staff Operations','Mechanic Operations','Monitoring','Platform Improvements','Payments'];
  statuses text[] := array['completed','in_progress','next','waiting'];
  sources text[] := array['Manual','Historical','Automated','Unclassified'];
  visibilities text[] := array['inherit','show','hide'];
  total_count integer;
  inserted_count integer;
  batch_id uuid;
begin
  if (select auth.uid()) is null or not public.is_reporting_owner() then
    raise exception using errcode = '42501', message = 'reporting owner access required';
  end if;
  if payload is null or jsonb_typeof(payload) is distinct from 'array' or jsonb_array_length(payload) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'import must contain between 1 and 100 updates';
  end if;
  total_count := jsonb_array_length(payload);
  for item in select value from jsonb_array_elements(payload) loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'each update must be an object';
    end if;
    for key in select jsonb_object_keys(item) loop
      if not (key = any(allowed_keys)) then raise exception using errcode = '22023', message = 'unsupported import field'; end if;
    end loop;
    if jsonb_typeof(item -> 'title') <> 'string'
      or jsonb_typeof(item -> 'summary') <> 'string'
      or jsonb_typeof(item -> 'why_it_matters') <> 'string'
      or jsonb_typeof(item -> 'category') <> 'string'
      or jsonb_typeof(item -> 'status') <> 'string'
      or length(trim(coalesce(item ->> 'title',''))) not between 1 and 140
      or length(trim(coalesce(item ->> 'summary',''))) not between 1 and 500
      or length(trim(coalesce(item ->> 'why_it_matters',''))) not between 1 and 500
      or item ->> 'category' is null or not (item ->> 'category' = any(categories))
      or item ->> 'status' is null or not (item ->> 'status' = any(statuses)) then
      raise exception using errcode = '22023', message = 'an update is missing required content or has an unsupported value';
    end if;
    if length(coalesce(item ->> 'notes','')) > 2000
      or length(coalesce(item ->> 'external_event_id','')) > 120
      or (item ? 'external_event_id' and length(trim(item ->> 'external_event_id')) < 3) then
      raise exception using errcode = '22023', message = 'an update contains text that is too long';
    end if;
    if item ? 'source' and not (item ->> 'source' = any(sources)) then
      raise exception using errcode = '22023', message = 'unsupported source';
    end if;
    if item ? 'source' and jsonb_typeof(item -> 'source') <> 'string'
      or item ? 'notes' and jsonb_typeof(item -> 'notes') <> 'string'
      or item ? 'external_event_id' and jsonb_typeof(item -> 'external_event_id') <> 'string'
      or item ? 'completed_date' and jsonb_typeof(item -> 'completed_date') <> 'string'
      or item ? 'completed_time' and jsonb_typeof(item -> 'completed_time') <> 'string' then
      raise exception using errcode = '22023', message = 'an update contains an invalid field type';
    end if;
    if item ? 'date_visibility' and not (item ->> 'date_visibility' = any(visibilities))
      or item ? 'time_visibility' and not (item ->> 'time_visibility' = any(visibilities)) then
      raise exception using errcode = '22023', message = 'unsupported date or time visibility';
    end if;
    if item ? 'highlight' and jsonb_typeof(item -> 'highlight') <> 'boolean'
      or item ? 'featured' and jsonb_typeof(item -> 'featured') <> 'boolean'
      or item ? 'display_order' and (jsonb_typeof(item -> 'display_order') <> 'number' or (item ->> 'display_order') !~ '^[0-9]{1,10}$') then
      raise exception using errcode = '22023', message = 'invalid highlight or display order';
    end if;
    if item ? 'highlight' and item ? 'featured' and item -> 'highlight' <> item -> 'featured' then
      raise exception using errcode = '22023', message = 'highlight and featured must match';
    end if;
    if item ? 'completed_date' then
      begin
        if (item ->> 'completed_date') !~ '^\d{4}-\d{2}-\d{2}$'
          or to_char(to_date(item ->> 'completed_date','YYYY-MM-DD'),'YYYY-MM-DD') <> item ->> 'completed_date' then
          raise exception using errcode = '22023', message = 'invalid completion date';
        end if;
      exception when others then raise exception using errcode = '22023', message = 'invalid completion date';
      end;
    end if;
    if item ? 'completed_time' then
      begin
        if (item ->> 'completed_time') !~ '^\d{2}:\d{2}(:\d{2})?$' then raise exception using errcode = '22023', message = 'invalid completion time'; end if;
        perform (item ->> 'completed_time')::time;
      exception when others then raise exception using errcode = '22023', message = 'invalid completion time';
      end;
    end if;
    if item ->> 'status' <> 'completed' and (item ? 'completed_date' or item ? 'completed_time') then
      raise exception using errcode = '22023', message = 'completion date or time requires completed status';
    end if;
    if item ? 'completed_time' and not (item ? 'completed_date') then
      raise exception using errcode = '22023', message = 'completion time requires a completion date';
    end if;
    if item ->> 'external_event_id' like 'reports-test-%' then
      raise exception using errcode = '22023', message = 'Test event IDs cannot be imported';
    end if;
  end loop;
  if exists (
    select json_item ->> 'external_event_id'
    from jsonb_array_elements(payload) as import_rows(json_item)
    where nullif(trim(json_item ->> 'external_event_id'),'') is not null
    group by json_item ->> 'external_event_id'
    having count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'duplicate event IDs in import';
  end if;

  insert into public.reporting_import_batches(owner_id, imported_count)
  values ((select auth.uid()), total_count) returning id into batch_id;

  insert into public.project_updates (
    title, summary, why_it_matters, internal_notes, category, status, workflow_state, visibility,
    featured, display_order, completed_at, completed_time, date_visibility, time_visibility,
    source_type, external_event_id, json_import_batch_id
  )
  select trim(json_item ->> 'title'), trim(json_item ->> 'summary'), trim(json_item ->> 'why_it_matters'),
    coalesce(json_item ->> 'notes',''), json_item ->> 'category', json_item ->> 'status', 'draft', 'management',
    coalesce((json_item ->> 'featured')::boolean, (json_item ->> 'highlight')::boolean, false),
    coalesce((json_item ->> 'display_order')::integer, (select coalesce(max(u.display_order),-1) from public.project_updates u) + ordinality::integer),
    nullif(json_item ->> 'completed_date','')::date, nullif(json_item ->> 'completed_time','')::time,
    coalesce(json_item ->> 'date_visibility','inherit'), coalesce(json_item ->> 'time_visibility','inherit'),
    case coalesce(json_item ->> 'source','Manual') when 'Manual' then 'manual' when 'Historical' then 'historical' when 'Automated' then 'automated' else null end,
    nullif(trim(json_item ->> 'external_event_id'),''), batch_id
  from jsonb_array_elements(payload) with ordinality as import_rows(json_item, ordinality)
  on conflict (external_event_id) where external_event_id is not null do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 0 then
    delete from public.reporting_import_batches where id = batch_id;
    return jsonb_build_object('imported', 0, 'skipped', total_count, 'batch_id', null);
  end if;
  update public.reporting_import_batches set imported_count = inserted_count where id = batch_id;
  return jsonb_build_object('imported', inserted_count, 'skipped', total_count - inserted_count, 'batch_id', batch_id);
end;
$$;

revoke all on function public.import_reporting_updates(jsonb) from public, anon, authenticated;
grant execute on function public.import_reporting_updates(jsonb) to authenticated;
