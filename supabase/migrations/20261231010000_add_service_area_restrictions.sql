create table public.service_area_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  effect text not null default 'allow' check (effect in ('allow','block')),
  rule_type text not null check (rule_type in ('district','sector','prefix','postcode')),
  rule_value text not null check (length(trim(rule_value)) between 1 and 12),
  enabled boolean not null default false,
  priority integer not null default 0 check (priority between -10000 and 10000),
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_area_rule_value_shape check (
    (rule_type = 'district' and upper(replace(trim(rule_value),' ','')) ~ '^[A-Z]{1,2}[0-9][A-Z]?$') or
    (rule_type = 'sector' and upper(replace(trim(rule_value),' ','')) ~ '^(?:[A-PR-UWYZ][0-9]|[A-PR-UWYZ][0-9]{2}|[A-PR-UWYZ][A-HK-Y][0-9]|[A-PR-UWYZ][A-HK-Y][0-9]{2}|[A-PR-UWYZ][0-9][A-HJKSTUW]|[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY])[0-9]$') or
    (rule_type = 'prefix' and upper(replace(trim(rule_value),' ','')) ~ '^[A-Z0-9]{2,7}$') or
    (rule_type = 'postcode' and upper(replace(trim(rule_value),' ','')) ~ '^[A-Z0-9]{5,7}$')
  ),
  constraint service_area_block_exact_only check (effect <> 'block' or rule_type = 'postcode')
);
create index service_area_rules_enabled_lookup_idx on public.service_area_rules (enabled, rule_type, priority desc);
create index service_area_rules_normalized_match_idx on public.service_area_rules (rule_type, (upper(replace(rule_value,' ',''))), priority desc) where enabled;
alter table public.service_area_rules enable row level security;
revoke all on public.service_area_rules from public, anon, authenticated, service_role;
grant select, insert, update on public.service_area_rules to authenticated;
create policy service_area_rules_admin_all on public.service_area_rules
  for all to authenticated using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

create table public.service_area_rule_audit (
  id bigint generated always as identity primary key,
  rule_id uuid not null,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('created','updated')),
  changed_at timestamptz not null default clock_timestamp(),
  before_state jsonb,
  after_state jsonb not null,
  constraint service_area_audit_bounded check (octet_length(coalesce(before_state,'{}'::jsonb)::text) <= 1200 and octet_length(after_state::text) <= 1200)
);
create index service_area_rule_audit_changed_idx on public.service_area_rule_audit (changed_at desc);
alter table public.service_area_rule_audit enable row level security;
revoke all on public.service_area_rule_audit from public, anon, authenticated, service_role;
grant select on public.service_area_rule_audit to authenticated;
create policy service_area_rule_audit_admin_read on public.service_area_rule_audit
  for select to authenticated using (public.has_role(array['admin']));

drop trigger if exists service_area_rules_set_updated_at on public.service_area_rules;
create trigger service_area_rules_set_updated_at before update on public.service_area_rules
for each row execute function public.set_updated_at();

create or replace function public.normalize_uk_postcode(p_postcode text)
returns text language plpgsql immutable set search_path = pg_catalog as $$
declare compact text;
begin
  compact := upper(regexp_replace(coalesce(p_postcode,''), '\s+', '', 'g'));
  if compact = 'GIR0AA' then return 'GIR 0AA'; end if;
  if compact !~ '^[A-Z0-9]{5,7}$' then return null; end if;
  if substring(compact from 1 for length(compact)-3) !~ '^(?:[A-PR-UWYZ][0-9]|[A-PR-UWYZ][0-9]{2}|[A-PR-UWYZ][A-HK-Y][0-9]|[A-PR-UWYZ][A-HK-Y][0-9]{2}|[A-PR-UWYZ][0-9][A-HJKSTUW]|[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY])$'
     or substring(compact from length(compact)-2 for 3) !~ '^[0-9][ABDEFGHJLNPQRSTUWXYZ]{2}$' then return null; end if;
  return substring(compact from 1 for length(compact)-3) || ' ' || right(compact,3);
end;
$$;

create or replace function public.service_area_decision(p_postcode text, p_include_rule boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  canonical text := public.normalize_uk_postcode(p_postcode);
  compact text;
  outward text;
  sector text;
  matched_rule public.service_area_rules%rowtype;
begin
  if canonical is null then return jsonb_build_object('serviceable',false,'valid',false); end if;
  compact := replace(canonical,' ','');
  outward := left(compact,length(compact)-3);
  sector := outward || left(right(compact,3),1);
  select * into matched_rule from public.service_area_rules r
  where r.enabled and case r.rule_type
    when 'postcode' then upper(replace(r.rule_value,' ','')) = compact
    when 'sector' then upper(replace(r.rule_value,' ','')) = sector
    when 'district' then upper(replace(r.rule_value,' ','')) = outward
    when 'prefix' then compact like upper(replace(r.rule_value,' ','')) || '%'
    else false end
  order by case when r.effect = 'block' and r.rule_type = 'postcode' then 0 when r.rule_type = 'postcode' then 1 when r.rule_type = 'sector' then 2 when r.rule_type = 'district' then 3 else 4 end,
    r.priority desc, r.created_at, r.id
  limit 1;
  if not found then
    if p_include_rule and public.has_role(array['admin']) then
      select * into matched_rule from public.service_area_rules r
      where not r.enabled and case r.rule_type
        when 'postcode' then upper(replace(r.rule_value,' ','')) = compact
        when 'sector' then upper(replace(r.rule_value,' ','')) = sector
        when 'district' then upper(replace(r.rule_value,' ','')) = outward
        when 'prefix' then compact like upper(replace(r.rule_value,' ','')) || '%'
        else false end
      order by case when r.rule_type = 'postcode' then 1 when r.rule_type = 'sector' then 2 when r.rule_type = 'district' then 3 else 4 end,
        r.priority desc, r.created_at, r.id
      limit 1;
      if found then
        return jsonb_build_object('serviceable',false,'valid',true,'rule',jsonb_build_object('id',matched_rule.id,'name',matched_rule.name,'effect',matched_rule.effect,'rule_type',matched_rule.rule_type,'rule_value',matched_rule.rule_value,'enabled',matched_rule.enabled));
      end if;
    end if;
    return jsonb_build_object('serviceable',false,'valid',true);
  end if;
  if p_include_rule and public.has_role(array['admin']) then
    return jsonb_build_object('serviceable',matched_rule.effect = 'allow','valid',true,'rule',jsonb_build_object('id',matched_rule.id,'name',matched_rule.name,'effect',matched_rule.effect,'rule_type',matched_rule.rule_type,'rule_value',matched_rule.rule_value,'enabled',matched_rule.enabled));
  end if;
  return jsonb_build_object('serviceable',matched_rule.effect = 'allow','valid',true);
end;
$$;
revoke all on function public.normalize_uk_postcode(text) from public, anon, authenticated;
revoke all on function public.service_area_decision(text,boolean) from public, anon, authenticated;
grant execute on function public.service_area_decision(text,boolean) to service_role;

create or replace function public.require_serviceable_postcode()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare decision jsonb;
begin
  if tg_op = 'UPDATE' and new.postcode is not distinct from old.postcode then return new; end if;
  decision := public.service_area_decision(new.postcode,false);
  if coalesce((decision->>'serviceable')::boolean,false) is not true then
    raise exception 'We are not currently covering this area.' using errcode = 'P0001', detail = 'service_area_restricted';
  end if;
  return new;
end;
$$;
drop trigger if exists bookings_require_serviceable_postcode on public.bookings;
create trigger bookings_require_serviceable_postcode before insert or update of postcode on public.bookings
for each row execute function public.require_serviceable_postcode();

create or replace function public.require_serviceable_job_booking()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare booking_postcode text;
begin
  if tg_op = 'UPDATE' and new.booking_id is not distinct from old.booking_id and new.assigned_mechanic_user_id is not distinct from old.assigned_mechanic_user_id then return new; end if;
  select postcode into booking_postcode from public.bookings where id = new.booking_id;
  if booking_postcode is null or coalesce((public.service_area_decision(booking_postcode,false)->>'serviceable')::boolean,false) is not true then
    raise exception 'This booking address is outside the current service area.' using errcode = 'P0001', detail = 'service_area_restricted';
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_require_serviceable_booking on public.jobs;
create trigger jobs_require_serviceable_booking before insert or update on public.jobs
for each row execute function public.require_serviceable_job_booking();

create or replace function public.admin_check_service_area_postcode(p_postcode text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not public.has_role(array['admin']) then raise exception 'Only admins can inspect service-area rule matches.' using errcode = '42501'; end if;
  return public.service_area_decision(p_postcode,true);
end;
$$;
revoke all on function public.admin_check_service_area_postcode(text) from public, anon, authenticated;
grant execute on function public.admin_check_service_area_postcode(text) to authenticated;

create or replace function public.is_serviceable_postcode(p_postcode text)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((public.service_area_decision(p_postcode,false)->>'serviceable')::boolean,false)
$$;
revoke all on function public.is_serviceable_postcode(text) from public;
grant execute on function public.is_serviceable_postcode(text) to anon, authenticated, service_role;

create or replace function public.audit_service_area_rule_change()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, auth as $$
begin
  if auth.uid() is null or not public.has_role(array['admin']) then raise exception 'Admin authorization is required.' using errcode = '42501'; end if;
  if tg_op = 'INSERT' then
    insert into public.service_area_rule_audit(rule_id,actor_user_id,action,after_state)
    values(new.id,auth.uid(),'created',jsonb_build_object('name',new.name,'effect',new.effect,'rule_type',new.rule_type,'rule_value',new.rule_value,'enabled',new.enabled,'priority',new.priority,'notes',new.notes));
    return new;
  end if;
  insert into public.service_area_rule_audit(rule_id,actor_user_id,action,before_state,after_state)
  values(new.id,auth.uid(),'updated',jsonb_build_object('name',old.name,'effect',old.effect,'rule_type',old.rule_type,'rule_value',old.rule_value,'enabled',old.enabled,'priority',old.priority,'notes',old.notes),jsonb_build_object('name',new.name,'effect',new.effect,'rule_type',new.rule_type,'rule_value',new.rule_value,'enabled',new.enabled,'priority',new.priority,'notes',new.notes));
  return new;
end;
$$;

-- Confirmed initial service sectors supplied by the owner. No districts are enabled.
insert into public.service_area_rules (name,effect,rule_type,rule_value,enabled,priority,notes) values
('Kirkcaldy','allow','sector','KY1 1',true,0,'Kirkcaldy core coverage'),
('Kirkcaldy','allow','sector','KY1 2',true,0,'Kirkcaldy core coverage'),
('Kirkcaldy','allow','sector','KY1 3',true,0,'Kirkcaldy core coverage'),
('Kirkcaldy','allow','sector','KY2 5',true,0,'Kirkcaldy core coverage'),
('Kirkcaldy','allow','sector','KY2 6',true,0,'Kirkcaldy core coverage'),
('Thornton','allow','sector','KY1 4',true,0,'Thornton initial coverage'),
('Glenrothes','allow','sector','KY6 1',true,0,'Glenrothes core coverage'),
('Glenrothes','allow','sector','KY6 2',true,0,'Glenrothes core coverage'),
('Glenrothes','allow','sector','KY7 4',true,0,'Glenrothes core coverage'),
('Glenrothes','allow','sector','KY7 5',true,0,'Glenrothes core coverage'),
('Glenrothes','allow','sector','KY7 9',true,0,'Glenrothes core coverage'),
('Dunfermline','allow','sector','KY11 4',true,0,'Dunfermline core coverage'),
('Dunfermline','allow','sector','KY11 8',true,0,'Dunfermline core coverage'),
('Dunfermline','allow','sector','KY12 0',true,0,'Dunfermline core coverage'),
('Dunfermline','allow','sector','KY12 7',true,0,'Dunfermline core coverage');

create trigger service_area_rules_audit after insert or update on public.service_area_rules
for each row execute function public.audit_service_area_rule_change();
