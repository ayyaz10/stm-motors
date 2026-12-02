-- Run against a disposable database with the mechanic application migrations applied.
begin;

do $$
declare
  fixture_id constant uuid := '0a004931-aca2-4d34-b2ed-003f60b26c66';
  claimed_count integer;
begin
  if has_table_privilege('anon', 'public.mechanic_application_notifications', 'SELECT')
    or has_table_privilege('authenticated', 'public.mechanic_application_notifications', 'UPDATE')
    or has_function_privilege('authenticated', 'public.claim_mechanic_application_notifications()', 'EXECUTE')
  then
    raise exception 'Queue must be inaccessible to browser roles';
  end if;

  begin
    insert into public.mechanic_applications (id, first_name, last_name, email, phone, postcode, mechanic_type)
    values (fixture_id, 'Test', 'Applicant', 'mechanic@example.test', '07000000000', 'AB12 3CD', 'mobile_mechanic');
    raise exception 'Roll back fixture submission' using errcode = 'P0010';
  exception when sqlstate 'P0010' then
    null;
  end;

  if exists (select 1 from public.mechanic_application_notifications where application_id = fixture_id) then
    raise exception 'A rolled-back submission must not leave notifications';
  end if;

  insert into public.mechanic_applications (id, first_name, last_name, email, phone, postcode, mechanic_type)
  values (fixture_id, 'Test', 'Applicant', 'mechanic@example.test', '07000000000', 'AB12 3CD', 'mobile_mechanic');

  insert into public.mechanic_applications (id, first_name, last_name, email, phone, postcode, mechanic_type)
  values (fixture_id, 'Test', 'Applicant', 'mechanic@example.test', '07000000000', 'AB12 3CD', 'mobile_mechanic')
  on conflict (id) do nothing;

  select count(*) into claimed_count from public.claim_mechanic_application_notifications()
  where application_id = fixture_id and attempts = 1;
  if claimed_count <> 2 then
    raise exception 'Expected exactly two newly claimed notifications';
  end if;

  if exists (select 1 from public.claim_mechanic_application_notifications() where application_id = fixture_id) then
    raise exception 'An active lease must prevent immediate reclaim';
  end if;

  update public.mechanic_application_notifications
  set status = 'accepted', provider_id = 'fixture-provider-id', accepted_at = now()
  where application_id = fixture_id and kind = 'applicant';
  update public.mechanic_application_notifications
  set next_attempt_at = now() - interval '1 second'
  where application_id = fixture_id and kind = 'hr';

  select count(*) into claimed_count from public.claim_mechanic_application_notifications()
  where application_id = fixture_id and kind = 'hr' and attempts = 2;
  if claimed_count <> 1 then
    raise exception 'Only the pending HR notification should be reclaimed';
  end if;

  update public.mechanic_application_notifications
  set next_attempt_at = now() - interval '1 second', first_attempt_at = now() - interval '23 hours'
  where application_id = fixture_id and kind = 'hr';
  select count(*) into claimed_count from public.claim_mechanic_application_notifications()
  where application_id = fixture_id;
  if claimed_count <> 0 or not exists (
      select 1 from public.mechanic_application_notifications
      where application_id = fixture_id and kind = 'hr' and status = 'failed'
    )
  then
    raise exception 'An expired notification must transition to failed';
  end if;

  update public.mechanic_applications set status = 'under_review', review_note = 'Fixture review'
  where id = fixture_id;
  if (select count(*) from public.mechanic_application_notifications where application_id = fixture_id) <> 2 then
    raise exception 'Staff review must not recreate notifications';
  end if;

  delete from public.mechanic_applications where id = fixture_id;
  if exists (select 1 from public.mechanic_application_notifications where application_id = fixture_id) then
    raise exception 'Staff deletion must remove associated notifications';
  end if;
end;
$$;

rollback;
