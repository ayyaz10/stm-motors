-- Run after migrations/001_reporting_platform.sql against a disposable, dedicated
-- Supabase project. Synthetic users and content are rolled back at the end.
begin;

insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('00000000-0000-0000-0000-00000000a001','authenticated','authenticated','owner-test@example.invalid','',now(),now()),
  ('00000000-0000-0000-0000-00000000a002','authenticated','authenticated','nonowner-test@example.invalid','',now(),now()),
  ('00000000-0000-0000-0000-00000000a003','authenticated','authenticated','staff-shaped-test@example.invalid','',now(),now())
on conflict (id) do nothing;
insert into public.reporting_owners(user_id)
values ('00000000-0000-0000-0000-00000000a001') on conflict do nothing;

insert into public.project_updates(id,title,summary,internal_notes,status,workflow_state,visibility) values
 ('00000000-0000-0000-0000-00000000b001','Published item','Visible summary','secret-note-one','completed','published','management'),
 ('00000000-0000-0000-0000-00000000b002','Draft item','Draft summary','secret-note-two','next','draft','management'),
 ('00000000-0000-0000-0000-00000000b003','Approved item','Approved summary','secret-note-three','next','approved','management'),
 ('00000000-0000-0000-0000-00000000b004','Internal item','Internal summary','secret-note-four','next','published','internal_only'),
 ('00000000-0000-0000-0000-00000000b005','Archived item','Archived summary','secret-note-five','next','archived','management');
insert into public.project_milestones(id,title,visibility) values
 ('00000000-0000-0000-0000-00000000c001','Management milestone','management'),
 ('00000000-0000-0000-0000-00000000c002','Internal milestone','internal_only');
insert into public.project_blockers(id,title,explanation,internal_notes,status,approved_for_management,visibility) values
 ('00000000-0000-0000-0000-00000000d001','Approved blocker','Management explanation','blocker-secret-one','waiting',true,'management'),
 ('00000000-0000-0000-0000-00000000d002','Unapproved blocker','Hidden explanation','blocker-secret-two','waiting',false,'management'),
 ('00000000-0000-0000-0000-00000000d003','Internal blocker','Hidden explanation','blocker-secret-three','waiting',true,'internal_only'),
 ('00000000-0000-0000-0000-00000000d004','Resolved blocker','Resolved explanation','blocker-secret-four','resolved',true,'management');

do $$
declare control_table text;
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_report' and column_name='internal_notes') then
    raise exception 'Public report view exposes internal_notes';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='published_project_blockers' and column_name='internal_notes') then
    raise exception 'Public blocker view exposes internal_notes';
  end if;
  foreach control_table in array array['reporting_owners','project_settings','project_updates','progress_categories','project_milestones','project_blockers','reporting_audit'] loop
    if has_table_privilege('anon','public.' || control_table,'select')
      or has_table_privilege('anon','public.' || control_table,'insert')
      or has_table_privilege('anon','public.' || control_table,'update')
      or has_table_privilege('anon','public.' || control_table,'delete') then
      raise exception 'Anonymous role has control-table access to %', control_table;
    end if;
  end loop;
end $$;

set local role anon;
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.published_project_report where id is not null;
  if visible_count <> 1 then raise exception 'Expected one published management update, found %', visible_count; end if;
  if exists (select 1 from public.published_project_report where title <> 'Published item') then raise exception 'Draft, approved, internal-only, or archived update leaked'; end if;
  if exists (select 1 from public.published_project_report where to_jsonb(published_project_report)::text like '%secret-note-%') then raise exception 'Update internal notes leaked'; end if;
  if (select count(*) from public.published_project_milestones) <> 1 then raise exception 'Internal milestone leaked or management milestone missing'; end if;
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
  if owner_rows <> 5 then raise exception 'Owner should see all five source updates, saw %', owner_rows; end if;
  insert into public.project_updates(id,title,summary,workflow_state,visibility)
    values ('00000000-0000-0000-0000-00000000b006','Owner write check','Synthetic draft','draft','management');
  update public.project_updates set summary='Owner update check' where id='00000000-0000-0000-0000-00000000b006';
  if not exists (select 1 from public.project_updates where id='00000000-0000-0000-0000-00000000b006' and summary='Owner update check') then raise exception 'Owner insert/update access failed'; end if;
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
