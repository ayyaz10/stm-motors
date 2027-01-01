begin;

do $$ declare actual_values text[]; rule_policy text; begin
  select array_agg(rule_value order by rule_value) into actual_values
  from public.service_area_rules where enabled;
  if actual_values is distinct from array['KY1 1','KY1 2','KY1 3','KY1 4','KY11 4','KY11 8','KY12 0','KY12 7','KY2 5','KY2 6','KY6 1','KY6 2','KY7 4','KY7 5','KY7 9']::text[] then
    raise exception 'initial service sectors do not match the approved list: %', actual_values;
  end if;
  if exists(select 1 from public.service_area_rules where enabled and rule_type <> 'sector') then
    raise exception 'an initial non-sector service rule is enabled';
  end if;
  if exists(select 1 from public.service_area_rules where enabled and rule_value in ('KY1','KY2','KY6','KY7','KY11','KY12')) then
    raise exception 'a broad district rule is enabled';
  end if;
end $$;

insert into auth.users(id,aud,role,email,encrypted_password)
values ('00000000-0000-0000-0000-000000000201','authenticated','authenticated','service-area-admin@example.invalid',''),
       ('00000000-0000-0000-0000-000000000202','authenticated','authenticated','service-area-mechanic@example.invalid','')
on conflict (id) do nothing;
insert into public.profiles(id,role,full_name)
values ('00000000-0000-0000-0000-000000000201','admin','Synthetic Admin'),
       ('00000000-0000-0000-0000-000000000202','mechanic','Synthetic Mechanic')
on conflict (id) do nothing;

alter table public.service_area_rules disable trigger service_area_rules_audit;
insert into public.service_area_rules(id,name,effect,rule_type,rule_value,enabled,priority) values
('00000000-0000-0000-0000-000000000101','Synthetic sector','allow','sector','KY1 1',true,0),
('00000000-0000-0000-0000-000000000102','Synthetic district','allow','district','KY1',true,0),
('00000000-0000-0000-0000-000000000103','Synthetic exact block','block','postcode','KY1 1AA',true,0),
('00000000-0000-0000-0000-000000000104','Disabled district','allow','district','KY2',false,100),
('00000000-0000-0000-0000-000000000105','Priority high allow','allow','postcode','KY3 1AA',true,100),
('00000000-0000-0000-0000-000000000106','Priority low allow','allow','postcode','KY3 1AA',true,0);
alter table public.service_area_rules enable trigger service_area_rules_audit;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000201',true);
do $$ begin
  if public.admin_check_service_area_postcode('KY3 1AA')->'rule'->>'name' <> 'Priority high allow' then raise exception 'higher-priority exact rule did not win'; end if;
  insert into public.service_area_rules(name,effect,rule_type,rule_value,enabled,priority,notes)
  values ('Admin permission check','allow','postcode','KY3 1AB',false,0,'fixture');
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000202',true);
do $$ begin
  begin
    insert into public.service_area_rules(name,effect,rule_type,rule_value,enabled,priority,notes)
    values ('Mechanic permission check','allow','postcode','KY3 1AC',false,0,'fixture');
    raise exception 'mechanic rule write unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000203',true);
do $$ begin
  begin
    insert into public.service_area_rules(name,effect,rule_type,rule_value,enabled,priority,notes)
    values ('Customer permission check','allow','postcode','KY3 1AD',false,0,'fixture');
    raise exception 'unauthorized rule write unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin
  if has_table_privilege('anon','public.service_area_rules','select') then raise exception 'anonymous access to service rules is enabled'; end if;
  if has_table_privilege('anon','public.service_area_rules','insert') then raise exception 'anonymous rule writes are enabled'; end if;
  if has_table_privilege('authenticated','public.service_area_rules','insert') is false then raise exception 'authenticated rule insert grant missing'; end if;
  if has_function_privilege('anon','public.service_area_decision(text,boolean)','execute') then raise exception 'anonymous detailed rule function is executable'; end if;
  if not has_function_privilege('anon','public.is_serviceable_postcode(text)','execute') then raise exception 'public boolean postcode check is unavailable'; end if;
  if not (select relrowsecurity from pg_class where oid='public.service_area_rules'::regclass) then raise exception 'service rules RLS is disabled'; end if;
  select qual into rule_policy from pg_policies where schemaname='public' and tablename='service_area_rules' and policyname='service_area_rules_admin_all';
  if rule_policy is null or rule_policy not like '%admin%' or rule_policy not like '%has_role%' then raise exception 'service rule writes are not Admin-only'; end if;
  if public.normalize_uk_postcode(' ky11ab ') <> 'KY1 1AB' then raise exception 'postcode normalization failed'; end if;
  if public.normalize_uk_postcode('KY1 1A!') is not null then raise exception 'malformed postcode accepted'; end if;
  if public.service_area_decision('ky1 1ab')->>'serviceable' <> 'true' then raise exception 'sector matching failed'; end if;
  if public.service_area_decision('KY1 9ZZ')->>'serviceable' <> 'true' then raise exception 'district matching failed'; end if;
  if public.service_area_decision('KY1 1AA')->>'serviceable' <> 'false' then raise exception 'blocked exact override failed'; end if;
  if public.service_area_decision('KY2 1AA')->>'serviceable' <> 'false' then raise exception 'disabled rule was matched'; end if;
  if public.service_area_decision('KY3 2AA')->>'serviceable' <> 'false' then raise exception 'unmatched postcode was not restricted'; end if;
  if public.service_area_decision('not-postcode')->>'valid' <> 'false' then raise exception 'malformed postcode was not rejected'; end if;
  if public.service_area_decision('KY1 1ZZ')->>'serviceable' <> 'true' then raise exception 'Kirkcaldy sector was not accepted'; end if;
  if public.service_area_decision('KY1 2ZZ')->>'serviceable' <> 'true' then raise exception 'Kirkcaldy sector was not accepted'; end if;
  if public.service_area_decision('KY1 3ZZ')->>'serviceable' <> 'true' then raise exception 'Kirkcaldy sector was not accepted'; end if;
  if public.service_area_decision('KY2 5ZZ')->>'serviceable' <> 'true' then raise exception 'Kirkcaldy sector was not accepted'; end if;
  if public.service_area_decision('KY2 6ZZ')->>'serviceable' <> 'true' then raise exception 'Kirkcaldy sector was not accepted'; end if;
  if public.service_area_decision('KY1 4ZZ')->>'serviceable' <> 'true' then raise exception 'Thornton sector was not accepted'; end if;
  if public.service_area_decision('KY6 1ZZ')->>'serviceable' <> 'true' then raise exception 'Glenrothes sector was not accepted'; end if;
  if public.service_area_decision('KY6 2ZZ')->>'serviceable' <> 'true' then raise exception 'Glenrothes sector was not accepted'; end if;
  if public.service_area_decision('KY7 4ZZ')->>'serviceable' <> 'true' then raise exception 'Glenrothes sector was not accepted'; end if;
  if public.service_area_decision('KY7 5ZZ')->>'serviceable' <> 'true' then raise exception 'Glenrothes sector was not accepted'; end if;
  if public.service_area_decision('KY7 9ZZ')->>'serviceable' <> 'true' then raise exception 'Glenrothes sector was not accepted'; end if;
  if public.service_area_decision('KY11 4ZZ')->>'serviceable' <> 'true' then raise exception 'Dunfermline sector was not accepted'; end if;
  if public.service_area_decision('KY11 8ZZ')->>'serviceable' <> 'true' then raise exception 'Dunfermline sector was not accepted'; end if;
  if public.service_area_decision('KY12 0ZZ')->>'serviceable' <> 'true' then raise exception 'Dunfermline sector was not accepted'; end if;
  if public.service_area_decision('KY12 7ZZ')->>'serviceable' <> 'true' then raise exception 'Dunfermline sector was not accepted'; end if;
  if public.service_area_decision('KY6 3ZZ')->>'serviceable' <> 'false' then raise exception 'unapproved Glenrothes adjacent sector was accepted'; end if;
  if public.service_area_decision('KY7 6ZZ')->>'serviceable' <> 'false' then raise exception 'unapproved Glenrothes adjacent sector was accepted'; end if;
  if public.service_area_decision('M1 1ZZ')->>'serviceable' <> 'false' then raise exception 'distant postcode was accepted'; end if;
end $$;

insert into public.bookings(full_name,phone,email,street_address_1,city,postcode,car_registration,booking_number)
values ('Synthetic Customer','07000000000','synthetic@example.invalid','1 Test Street','Test City','KY1 1AB','TEST123','SYN-AREA-ALLOW');
alter table public.bookings disable trigger bookings_require_serviceable_postcode;
insert into public.bookings(full_name,phone,email,street_address_1,city,postcode,car_registration,booking_number)
values ('Synthetic Customer','07000000000','synthetic@example.invalid','1 Test Street','Test City','KY3 1ZZ','TEST123','SYN-AREA-LEGACY-RESTRICTED');
alter table public.bookings enable trigger bookings_require_serviceable_postcode;

alter table public.jobs disable trigger jobs_require_serviceable_booking;
insert into public.jobs(booking_id,status)
select id,'unassigned' from public.bookings where booking_number='SYN-AREA-LEGACY-RESTRICTED';
alter table public.jobs enable trigger jobs_require_serviceable_booking;

select set_config('request.jwt.claim.role','service_role',true);
insert into public.jobs(booking_id,status)
select id,'unassigned' from public.bookings where booking_number='SYN-AREA-ALLOW';
update public.jobs set assigned_mechanic_user_id='00000000-0000-0000-0000-000000000202'
where booking_id=(select id from public.bookings where booking_number='SYN-AREA-ALLOW');
do $$ begin
  begin
    insert into public.bookings(full_name,phone,email,street_address_1,city,postcode,car_registration,booking_number)
    values ('Synthetic Customer','07000000000','synthetic@example.invalid','1 Test Street','Test City','KY3 1AA','TEST123','SYN-AREA-DENY');
    raise exception 'restricted booking insert unexpectedly succeeded';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'We are not currently covering this area.' then raise; end if;
  end;
  begin
    insert into public.jobs(booking_id,status)
    select id,'unassigned' from public.bookings where booking_number='SYN-AREA-LEGACY-RESTRICTED';
    raise exception 'restricted mechanic job unexpectedly succeeded';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'This booking address is outside the current service area.' then raise; end if;
  end;
  begin
    update public.jobs set booking_id=(select id from public.bookings where booking_number='SYN-AREA-LEGACY-RESTRICTED')
    where booking_id=(select id from public.bookings where booking_number='SYN-AREA-ALLOW');
    raise exception 'restricted job reassignment unexpectedly succeeded';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'This booking address is outside the current service area.' then raise; end if;
  end;
  begin
    update public.jobs set assigned_mechanic_user_id='00000000-0000-0000-0000-000000000202'
    where booking_id=(select id from public.bookings where booking_number='SYN-AREA-LEGACY-RESTRICTED');
    raise exception 'mechanic assignment to a restricted job unexpectedly succeeded';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'This booking address is outside the current service area.' then raise; end if;
  end;
end $$;

rollback;
