-- Rollback-only Import Updates acceptance fixture.
-- Run after Reports migrations 001-009 in a disposable Reports-compatible DB.
begin;

insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('00000000-0000-0000-0000-00000000e001','authenticated','authenticated','import-owner@example.invalid','',now(),now()),
  ('00000000-0000-0000-0000-00000000e002','authenticated','authenticated','import-nonowner@example.invalid','',now(),now());
insert into public.reporting_owners(user_id) values ('00000000-0000-0000-0000-00000000e001');

insert into public.project_updates(title,summary,why_it_matters,category,status,workflow_state,visibility,external_event_id)
values
  ('Existing published event','Original published content.','Preserve published content.','Platform Improvements','next','published','management','import-event-published'),
  ('Existing approved event','Original approved content.','Preserve approved content.','Payments','waiting','approved','management','import-event-approved'),
  ('Existing archived event','Original archived content.','Preserve archived content.','Monitoring','in_progress','archived','management','import-event-archived');

create function public.reports_ci_assert_import_rejected(p_payload jsonb)
returns void language plpgsql as $$
begin
  begin
    perform public.import_reporting_updates(p_payload);
    raise exception using errcode='P0001', message='Invalid import unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;
end;
$$;
revoke all on function public.reports_ci_assert_import_rejected(jsonb) from public, anon, authenticated;
grant execute on function public.reports_ci_assert_import_rejected(jsonb) to authenticated;

do $$
begin
  if has_function_privilege('anon','public.import_reporting_updates(jsonb)','execute') then
    raise exception 'Anonymous role can execute Reports JSON import';
  end if;
  if not has_function_privilege('authenticated','public.import_reporting_updates(jsonb)','execute') then
    raise exception 'Authenticated role cannot call Reports JSON import';
  end if;
  if has_table_privilege('anon','public.reporting_import_batches','select') then
    raise exception 'Anonymous role can read private import provenance';
  end if;
  if not has_table_privilege('authenticated','public.reporting_import_batches','select') then
    raise exception 'Authenticated owners cannot read import provenance';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform public.import_reporting_updates('[{"title":"Anonymous","summary":"A summary.","why_it_matters":"A reason.","category":"Platform Improvements","status":"next"}]'::jsonb);
    raise exception using errcode='P0001', message='Anonymous import unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e002',true);
do $$
begin
  begin
    perform public.import_reporting_updates('[{"title":"Non-owner","summary":"A summary.","why_it_matters":"A reason.","category":"Platform Improvements","status":"next"}]'::jsonb);
    raise exception using errcode='P0001', message='Non-owner import unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.reporting_import_batches) then
    raise exception 'Non-owner can read private import provenance';
  end if;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e001',true);
do $$
declare
  response jsonb;
  batch_id uuid;
  batch_count integer;
begin
  if not public.is_reporting_owner() then raise exception 'Synthetic owner identity was not recognized'; end if;
  select count(*) into batch_count from public.reporting_import_batches;

  response := public.import_reporting_updates('[
    {"title":"Imported draft","summary":"A consistent price list is being prepared.","why_it_matters":"Customers can understand service costs.","category":"Platform Improvements","status":"next","notes":"Private import note.","external_event_id":"import-event-new"},
    {"title":"Imported verified product status","summary":"A separate product status is supplied.","why_it_matters":"Deployment state stays independent from reporting state.","category":"Platform Improvements","status":"completed","deployment_status":"live_verified","external_event_id":"import-event-deployment-status"},
    {"title":"Duplicate published","summary":"Must remain unchanged.","why_it_matters":"Preserve the existing published item.","category":"Payments","status":"waiting","external_event_id":"import-event-published"},
    {"title":"Duplicate approved","summary":"Must remain unchanged.","why_it_matters":"Preserve the existing approved item.","category":"Payments","status":"waiting","external_event_id":"import-event-approved"},
    {"title":"Duplicate archived","summary":"Must remain unchanged.","why_it_matters":"Preserve the existing archived item.","category":"Monitoring","status":"waiting","external_event_id":"import-event-archived"}
  ]'::jsonb);
  if (response->>'imported')::integer <> 2 or (response->>'skipped')::integer <> 3 then
    raise exception 'Duplicate-aware import returned unexpected counts: %', response;
  end if;

  batch_id := (response->>'batch_id')::uuid;
  if not exists (
    select 1 from public.project_updates
    where external_event_id='import-event-new' and workflow_state='draft' and visibility='management'
      and source_type='manual' and not featured and internal_notes='Private import note.' and published_at is null
      and deployment_status='local' and json_import_batch_id=batch_id
  ) then raise exception 'Imported row did not retain Manual/Draft/management-visible defaults and private provenance'; end if;
  if not exists (
    select 1 from public.project_updates
    where external_event_id='import-event-deployment-status' and deployment_status='live_verified'
      and workflow_state='draft' and source_type='manual' and published_at is null and json_import_batch_id=batch_id
  ) then raise exception 'Import did not preserve its explicit product deployment status as a private Draft'; end if;
  if (select imported_count from public.reporting_import_batches where id=batch_id) <> 2
    or (select owner_id from public.reporting_import_batches where id=batch_id) <> auth.uid() then
    raise exception 'Private import batch owner/count is incorrect';
  end if;
  if exists (select 1 from public.published_project_report where title='Imported draft') then
    raise exception 'Imported Draft leaked into the public report';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='published_project_report'
      and column_name in ('internal_notes','source_type','source_repository','source_reference','json_import_batch_id','deployment_status')
  ) then raise exception 'Private import metadata is exposed by the public view'; end if;

  if (select title from public.project_updates where external_event_id='import-event-published') <> 'Existing published event'
    or (select workflow_state from public.project_updates where external_event_id='import-event-published') <> 'published'
    or (select title from public.project_updates where external_event_id='import-event-approved') <> 'Existing approved event'
    or (select workflow_state from public.project_updates where external_event_id='import-event-approved') <> 'approved'
    or (select title from public.project_updates where external_event_id='import-event-archived') <> 'Existing archived event'
    or (select workflow_state from public.project_updates where external_event_id='import-event-archived') <> 'archived' then
    raise exception 'Duplicate import changed a published, approved, or archived record';
  end if;

  perform public.reports_ci_assert_import_rejected('[{"title":"Missing fields"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Bad enum","summary":"A summary.","why_it_matters":"A reason.","category":"Unknown","status":"next"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Bad status","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"active"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Bad deployment status","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"next","deployment_status":"published"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected(jsonb_build_array(jsonb_build_object('title',repeat('x',141),'summary','A summary.','why_it_matters','A reason.','category','Payments','status','next')));
  perform public.reports_ci_assert_import_rejected('[{"title":"Bad date","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"completed","completed_date":"2026-02-30"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Bad time","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"completed","completed_date":"2026-02-28","completed_time":"25:90"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Test marker","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"next","external_event_id":"reports-test-import-ci"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('{"updates":[]}'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"Valid first row","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"next","external_event_id":"import-atomic-valid"},{"title":"Invalid second row","summary":"A summary.","why_it_matters":"A reason.","category":"Unknown","status":"next"}]'::jsonb);
  perform public.reports_ci_assert_import_rejected('[{"title":"First duplicate","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"next","external_event_id":"import-same-id"},{"title":"Second duplicate","summary":"A summary.","why_it_matters":"A reason.","category":"Payments","status":"next","external_event_id":"import-same-id"}]'::jsonb);

  if exists (select 1 from public.project_updates where external_event_id in ('import-atomic-valid','import-same-id','reports-test-import-ci'))
    or (select count(*) from public.reporting_import_batches) <> batch_count + 1 then
    raise exception 'Rejected batch left imported rows or orphaned batch provenance';
  end if;

  insert into public.project_updates(title,summary,why_it_matters,category,status,workflow_state,visibility,external_event_id)
  values ('Published Test protection','Synthetic test only.','Verify public Test exclusion.','Platform Improvements','next','published','management','reports-test-ci-protection');
  if (select source_type from public.project_updates where external_event_id='reports-test-ci-protection') <> 'test'
    or exists (select 1 from public.published_project_report where title='Published Test protection') then
    raise exception 'Existing Test protections changed';
  end if;
end;
$$;

reset role;
rollback;
