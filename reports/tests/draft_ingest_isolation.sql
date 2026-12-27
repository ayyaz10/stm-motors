-- Disposable dedicated Reports database only, after migrations 001-005.
begin;
select set_config('reports.fixture_event_id', 'fixture-' || gen_random_uuid()::text, true);
set local role service_role;
select public.ingest_reporting_draft(jsonb_build_object(
  'external_event_id', current_setting('reports.fixture_event_id'),
  'title', 'Fixture waiting item',
  'summary', 'A sample update is waiting for its owner to review it.',
  'why_it_matters', 'Management should see the update only after the owner approves it.',
  'category', 'Platform Improvements', 'status', 'waiting', 'completed_at', null,
  'source_repository', 'fixture/reports', 'source_reference', 'fixture run'
));
do $$
declare first_id uuid; second_id uuid; row_count integer;
begin
  select id into first_id from public.project_updates where external_event_id = current_setting('reports.fixture_event_id');
  if not found then raise exception 'service role could not create a draft'; end if;
  perform public.ingest_reporting_draft(jsonb_build_object(
    'external_event_id', current_setting('reports.fixture_event_id'),
    'title', 'Fixture waiting item revised',
    'summary', 'The existing sample update was revised before owner review.',
    'why_it_matters', 'A retry should update one pending draft and never create another row.',
    'category', 'Platform Improvements', 'status', 'waiting', 'completed_at', null,
    'source_repository', 'fixture/reports', 'source_reference', 'fixture run retry'
  ));
  select id into second_id from public.project_updates where external_event_id = current_setting('reports.fixture_event_id');
  select count(*) into row_count from public.project_updates where external_event_id = current_setting('reports.fixture_event_id');
  if first_id <> second_id or row_count <> 1 then raise exception 'retry created a duplicate'; end if;
  if (select workflow_state <> 'pending_approval' or published_at is not null from public.project_updates where id = first_id) then raise exception 'draft was published or not pending'; end if;
  if (select internal_notes <> '' from public.project_updates where id = first_id) then raise exception 'unexpected internal note'; end if;
  if not exists (select 1 from public.project_updates where id = first_id and source_type='automated') then raise exception 'ordinary GitHub ingest was not kept Automated'; end if;
  if exists (select 1 from public.published_project_report where id = first_id) then raise exception 'pending draft is public'; end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_report' and column_name in ('internal_notes','source_reference','source_repository','external_event_id')) then raise exception 'private fields leaked through published view'; end if;
  update public.project_updates set workflow_state='published', published_at=now() where id=first_id;
  if (public.ingest_reporting_draft(jsonb_build_object(
    'external_event_id', current_setting('reports.fixture_event_id'),
    'title', 'Attempted automatic overwrite',
    'summary', 'This retry must not replace content already approved by its owner.',
    'why_it_matters', 'Manual owner approval protects the accuracy of the published report.',
    'category', 'Platform Improvements', 'status', 'waiting', 'completed_at', null,
    'source_repository', 'fixture/reports', 'source_reference', 'fixture overwrite'
  )) ->> 'status') <> 'protected' then raise exception 'published event was not protected'; end if;
  if (select title <> 'Fixture waiting item revised' or published_at is null from public.project_updates where id=first_id) then raise exception 'published content was overwritten'; end if;
  perform public.ingest_reporting_draft(jsonb_build_object(
    'external_event_id', 'reports-test-fixture-001',
    'title', 'Explicit automated test event',
    'summary', 'This test update must never reach the public report.',
    'why_it_matters', 'The owner can inspect test records without exposing them to management.',
    'category', 'Platform Improvements', 'status', 'waiting', 'completed_at', null,
    'source_repository', 'fixture/reports', 'source_reference', 'test fixture'
  ));
  select id into second_id from public.project_updates where external_event_id='reports-test-fixture-001';
  if not exists (select 1 from public.project_updates where id=second_id and source_type='test') then raise exception 'explicit test event was not classified as Test'; end if;
  update public.project_updates set workflow_state='published',published_at=now() where id=second_id;
  if exists (select 1 from public.published_project_report where id=second_id) then raise exception 'published test event leaked through the database view'; end if;
end;
$$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.ingest_reporting_draft(jsonb)', 'EXECUTE') then raise exception 'anonymous role can ingest'; end if;
  if has_function_privilege('authenticated', 'public.ingest_reporting_draft(jsonb)', 'EXECUTE') then raise exception 'authenticated role can ingest'; end if;
end;
$$;
rollback;
