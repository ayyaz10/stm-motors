-- Short-lived, registration-specific DVSA lookup cache. These rows are not
-- general catalogue entries and are never readable by browser roles. Entries expire
-- after seven days and are deleted opportunistically on cache reads.
create table if not exists public.dvsa_vehicle_lookup_cache (
  registration text primary key,
  make text,
  model text,
  fuel_type text,
  engine_size_cc integer,
  primary_colour text,
  registration_date date,
  first_used_date date,
  manufacture_date date,
  source text not null default 'dvsa' check (source = 'dvsa'),
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint dvsa_vehicle_lookup_registration_normalized check (
    registration = upper(regexp_replace(registration, '\s+', '', 'g'))
  ),
  constraint dvsa_vehicle_lookup_engine_size_positive check (engine_size_cc is null or engine_size_cc > 0)
);

create index if not exists dvsa_vehicle_lookup_cache_expires_at_idx
  on public.dvsa_vehicle_lookup_cache (expires_at);

alter table public.dvsa_vehicle_lookup_cache enable row level security;
revoke all on public.dvsa_vehicle_lookup_cache from public, anon, authenticated;

create or replace function public.get_fresh_dvsa_vehicle_lookup(p_registration text)
returns table (
  registration text, make text, model text, fuel_type text, engine_size_cc integer,
  primary_colour text, registration_date date, first_used_date date,
  manufacture_date date, fetched_at timestamptz, expires_at timestamptz
)
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  delete from public.dvsa_vehicle_lookup_cache where expires_at <= now();
  return query
  select c.registration, c.make, c.model, c.fuel_type, c.engine_size_cc,
         c.primary_colour, c.registration_date, c.first_used_date,
         c.manufacture_date, c.fetched_at, c.expires_at
  from public.dvsa_vehicle_lookup_cache as c
  where c.registration = upper(regexp_replace(coalesce(p_registration, ''), '\s+', '', 'g'))
    and c.expires_at > now()
  limit 1;
end;
$$;

create or replace function public.cache_dvsa_vehicle_lookup(
  p_registration text, p_make text, p_model text, p_fuel_type text,
  p_engine_size_cc integer, p_primary_colour text, p_registration_date date,
  p_first_used_date date, p_manufacture_date date
)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  normalized_registration text := upper(regexp_replace(coalesce(p_registration, ''), '\s+', '', 'g'));
begin
  if normalized_registration !~ '^(?:[A-HJ-PR-Y]{2}(?:0[1-9]|[1-9][0-9])[A-HJ-PR-Z]{3}|[A-HJ-PR-Y][0-9]{1,3}[A-HJ-PR-Z]{3}|[A-HJ-PR-Z]{3}[0-9]{1,3}[A-HJ-PR-Y]|[A-Z]{1,3}[0-9]{1,4}[A-Z]?)$' then
    raise exception 'Invalid registration';
  end if;
  if p_engine_size_cc is not null and p_engine_size_cc <= 0 then raise exception 'Invalid engine size'; end if;
  insert into public.dvsa_vehicle_lookup_cache as existing (
    registration, make, model, fuel_type, engine_size_cc, primary_colour,
    registration_date, first_used_date, manufacture_date, source, fetched_at, expires_at
  ) values (
    normalized_registration, nullif(btrim(p_make), ''), nullif(btrim(p_model), ''),
    nullif(btrim(p_fuel_type), ''), p_engine_size_cc, nullif(btrim(p_primary_colour), ''),
    p_registration_date, p_first_used_date, p_manufacture_date, 'dvsa', now(), now() + interval '7 days'
  )
  on conflict (registration) do update set
    make = coalesce(excluded.make, existing.make),
    model = coalesce(excluded.model, existing.model),
    fuel_type = coalesce(excluded.fuel_type, existing.fuel_type),
    engine_size_cc = coalesce(excluded.engine_size_cc, existing.engine_size_cc),
    primary_colour = coalesce(excluded.primary_colour, existing.primary_colour),
    registration_date = coalesce(excluded.registration_date, existing.registration_date),
    first_used_date = coalesce(excluded.first_used_date, existing.first_used_date),
    manufacture_date = coalesce(excluded.manufacture_date, existing.manufacture_date),
    source = 'dvsa', fetched_at = now(), expires_at = now() + interval '7 days';
end;
$$;

revoke all on function public.get_fresh_dvsa_vehicle_lookup(text) from public, anon, authenticated;
revoke all on function public.cache_dvsa_vehicle_lookup(text, text, text, text, integer, text, date, date, date) from public, anon, authenticated;
grant execute on function public.get_fresh_dvsa_vehicle_lookup(text) to service_role;
grant execute on function public.cache_dvsa_vehicle_lookup(text, text, text, text, integer, text, date, date, date) to service_role;
