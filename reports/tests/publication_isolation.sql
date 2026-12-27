-- Run after migrations/001_reporting_platform.sql through 006_audited_test_deletion.sql
-- against a disposable, dedicated Supabase project. Synthetic users and content are rolled back at the end.
begin;

insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('00000000-0000-0000-0000-00000000a001','authenticated','authenticated','owner-test@example.invalid','',now(),now()),
  ('00000000-0000-0000-0000-00000000a002','authenticated','authenticated','nonowner-test@example.invalid','',now(),now()),
  ('00000000-0000-0000-0000-00000000a003','authenticated','authenticated','staff-shaped-test@example.invalid','',now(),now())
on conflict (id) do nothing;
insert into public.reporting_owners(user_id)
values ('00000000-0000-0000-0000-00000000a001') on conflict do nothing;

insert into public.project_updates(id,title,summary,internal_notes,status,workflow_state,visibility,completed_at,completed_time,published_at) values
 ('00000000-0000-0000-0000-00000000b001','Published item','Visible summary','secret-note-one','completed','published','management','2026-12-26','14:35','2026-12-27 10:15:00+00'),
 ('00000000-0000-0000-0000-00000000b002','Draft item','Draft summary','secret-note-two','next','draft','management'),
 ('00000000-0000-0000-0000-00000000b003','Approved item','Approved summary','secret-note-three','next','approved','management'),
 ('00000000-0000-0000-0000-00000000b004','Internal item','Internal summary','secret-note-four','next','published','internal_only'),
 ('00000000-0000-0000-0000-00000000b005','Archived item','Archived summary','secret-note-five','next','archived','management'),
 ('00000000-0000-0000-0000-00000000b006','Date and time override','Visible override','secret-note-six','next','published','management',null,null,'2026-12-25 16:20:00+00'),
 ('00000000-0000-0000-0000-00000000b007','Time only override','Visible time','secret-note-seven','next','published','management',null,null,'2026-12-24 11:40:00+00');
update public.project_updates set date_visibility='show',time_visibility='show' where id='00000000-0000-0000-0000-00000000b006';
update public.project_updates set date_visibility='hide',time_visibility='show' where id='00000000-0000-0000-0000-00000000b007';
update public.project_updates set external_event_id='fixture:event-1',source_repository='fixture/reports',source_reference='PR #1' where id='00000000-0000-0000-0000-00000000b001';
insert into public.project_updates(id,title,summary,workflow_state,visibility,external_event_id,source_repository,source_reference) values
 ('00000000-0000-0000-0000-00000000b009','Published test update','Must remain private','published','management','reports-test-isolation-001','fixture/reports','test fixture');
insert into public.project_updates(id,title,summary,workflow_state,visibility,external_event_id)
values ('00000000-0000-0000-0000-00000000b010','Disposable test update','Safe to delete','draft','management','reports-test-isolation-002');
insert into public.project_milestones(id,title,target_date,visibility,date_visibility) values
 ('00000000-0000-0000-0000-00000000c001','Management milestone','2026-12-30','management','inherit'),
 ('00000000-0000-0000-0000-00000000c002','Internal milestone',null,'internal_only','inherit'),
 ('00000000-0000-0000-0000-00000000c003','Date override milestone','2026-12-31','management','show');
insert into public.project_blockers(id,title,explanation,internal_notes,status,approved_for_management,visibility) values
 ('00000000-0000-0000-0000-00000000d001','Approved blocker','Management explanation','blocker-secret-one','waiting',true,'management'),
 ('00000000-0000-0000-0000-00000000d002','Unapproved blocker','Hidden explanation','blocker-secret-two','waiting',false,'management'),
 ('00000000-0000-0000-0000-00000000d003','Internal blocker','Hidden explanation','blocker-secret-three','waiting',true,'internal_only'),
 ('00000000-0000-0000-0000-00000000d004','Resolved blocker','Resolved explanation','blocker-secret-four','resolved',true,'management');
update public.project_settings set show_dates=false, show_times=false where id=true;

do $$
declare control_table text;
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_report' and column_name='internal_notes') then
    raise exception 'Public report view exposes internal_notes';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_report' and column_name in ('source_type','source_repository','source_reference','external_event_id')) then
    raise exception 'Public report view exposes internal source metadata';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_blockers' and column_name='internal_notes') then
    raise exception 'Public blocker view exposes internal_notes';
  end if;
  foreach control_table in array array['reporting_owners','project_settings','project_updates','progress_categories','project_milestones','project_blockers','reporting_audit','reporting_test_deletion_audit'] loop
    if has_table_privilege('anon','public.' || control_table,'select')
      or has_table_privilege('anon','public.' || control_table,'insert')
      or has_table_privilege('anon','public.' || control_table,'update')
      or has_table_privilege('anon','public.' || control_table,'delete') then
      raise exception 'Anonymous role has control-table access to %', control_table;
    end if;
  end loop;
  if has_function_privilege('anon','public.delete_reporting_test_updates(uuid[])','execute') then
    raise exception 'Anonymous role can execute permanent Test deletion';
  end if;
end $$;

set local role anon;
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.published_project_report where id is not null;
  if visible_count <> 3 then raise exception 'Expected three published management updates, found %', visible_count; end if;
  if exists (select 1 from public.published_project_report where title='Published test update') then raise exception 'Published Test update leaked through the public database view'; end if;
  if exists (select 1 from public.published_project_report where title not in ('Published item','Date and time override','Time only override')) then raise exception 'Draft, approved, internal-only, or archived update leaked'; end if;
  if exists (select 1 from public.published_project_report where to_jsonb(published_project_report)::text like '%secret-note-%') then raise exception 'Update internal notes leaked'; end if;
  if exists (select 1 from public.published_project_report where id='00000000-0000-0000-0000-00000000b001' and (display_date is not null or display_time is not null or created_at is not null or completed_at is not null or published_at is not null)) then raise exception 'Inherited hidden timestamps leaked'; end if;
  if not exists (select 1 from public.published_project_report where id='00000000-0000-0000-0000-00000000b006' and display_date='2026-12-25' and display_time='16:20:00') then raise exception 'Per-update show overrides were not applied'; end if;
  if not exists (select 1 from public.published_project_report where id='00000000-0000-0000-0000-00000000b007' and display_date is null and display_time='11:40:00' and published_at is null) then raise exception 'Date-hidden/time-visible override leaked the date'; end if;
  if (select count(*) from public.published_project_milestones) <> 2 then raise exception 'Internal milestone leaked or management milestone missing'; end if;
  if exists (select 1 from public.published_project_milestones where id='00000000-0000-0000-0000-00000000c001' and display_date is not null) then raise exception 'Inherited hidden milestone date leaked'; end if;
  if not exists (select 1 from public.published_project_milestones where id='00000000-0000-0000-0000-00000000c003' and display_date='2026-12-31') then raise exception 'Milestone show override was not applied'; end if;
  if (select count(*) from public.published_project_blockers) <> 1 then raise exception 'Unapproved, internal, or resolved blocker leaked'; end if;
  if exists (select 1 from public.published_project_blockers where to_jsonb(published_project_blockers)::text like '%blocker-secret-%') then raise exception 'Blocker internal notes leaked'; end if;
  begin
    perform 1 from public.project_updates;
    raise exception using errcode='P0001', message='Anonymous source-table access unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.project_updates(title,summary) values ('Anonymous control write','Must fail');
    raise exception using errcode='P0001', message='Anonymous control write unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a001',true);
do $$
declare owner_rows integer;
begin
  if not public.is_reporting_owner() then raise exception 'Allowlisted owner identity was not recognized'; end if;
  select count(*) into owner_rows from public.project_updates;
  if owner_rows <> 9 then raise exception 'Owner should see all nine source updates, saw %', owner_rows; end if;
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b001' and source_type='automated') then raise exception 'Ingest provenance did not classify the update as Automated'; end if;
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b009' and source_type='test' and external_event_id='reports-test-isolation-001' and source_repository='fixture/reports' and source_reference='test fixture') then raise exception 'Owner cannot inspect test badge or provenance'; end if;
  begin
    insert into public.project_updates(id,title,summary,source_type)
      values ('00000000-0000-0000-0000-00000000b011','Unmarked test type','Must be rejected','test');
    raise exception using errcode='P0001', message='Test classification without an explicit test event was accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.delete_reporting_test_updates(array[
    '00000000-0000-0000-0000-00000000b009'::uuid,
    '00000000-0000-0000-0000-00000000b010'::uuid,
    '00000000-0000-0000-0000-00000000b001'::uuid
  ])) <> 2 then raise exception 'Test-only deletion did not delete exactly the two Test rows'; end if;
  if exists (select 1 from public.project_updates where id in ('00000000-0000-0000-0000-00000000b009','00000000-0000-0000-0000-00000000b010')) then raise exception 'Deleted Test row remains in owner control'; end if;
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b001' and source_type='automated') then raise exception 'Test deletion removed a real Automated update'; end if;
  if (select count(*) from public.reporting_test_deletion_audit where original_update_id in ('00000000-0000-0000-0000-00000000b009','00000000-0000-0000-0000-00000000b010')) <> 2 then raise exception 'Test deletion audit did not preserve both private records'; end if;
  if exists (select 1 from public.published_project_report where id in ('00000000-0000-0000-0000-00000000b009','00000000-0000-0000-0000-00000000b010')) then raise exception 'Deleted Test row remains public'; end if;
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b001' and completed_time='14:35' and published_at='2026-12-27 10:15:00+00') then raise exception 'Owner lost exact update timestamps'; end if;
  insert into public.project_updates(id,title,summary,workflow_state,visibility)
    values ('00000000-0000-0000-0000-00000000b008','Owner write check','Synthetic draft','draft','management');
  update public.project_updates set summary='Owner update check' where id='00000000-0000-0000-0000-00000000b008';
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b008' and summary='Owner update check') then raise exception 'Owner insert/update access failed'; end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a002',true);
do $$
begin
  if public.is_reporting_owner() then raise exception 'Non-owner was recognized as owner'; end if;
  if exists (select 1 from public.project_updates) then raise exception 'Non-owner can read control records'; end if;
  update public.project_updates set summary='Unauthorized' where id='00000000-0000-0000-0000-00000000b001';
  if exists (select 1 from public.project_updates where summary='Unauthorized') then raise exception 'Non-owner changed a control record'; end if;
  begin
    insert into public.project_updates(title,summary) values ('Non-owner write','Must fail');
    raise exception using errcode='P0001', message='Non-owner control write unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.delete_reporting_test_updates(array[]::uuid[]);
    raise exception using errcode='P0001', message='Non-owner Test deletion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Staff-shaped JWT claims in this dedicated project grant no reporting access.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000a003","role":"authenticated","app_metadata":{"role":"admin","roles":["admin","staff"]}}',true);
do $$
begin
  if public.is_reporting_owner() then raise exception 'Staff-shaped claims granted owner access'; end if;
  if exists (select 1 from public.project_updates) then raise exception 'Staff-shaped user can read control records'; end if;
end $$;
reset role;

rollback;
