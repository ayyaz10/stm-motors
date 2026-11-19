alter table public.bookings
  add column if not exists referral_source text,
  add column if not exists referral_details text;

alter table public.bookings
  drop constraint if exists bookings_referral_source_check;

alter table public.bookings
  add constraint bookings_referral_source_check check (
    referral_source is null or referral_source in (
      'google_search',
      'facebook',
      'instagram',
      'tiktok',
      'linkedin',
      'indeed_or_job_board',
      'friend_or_colleague',
      'existing_customer_or_partner',
      'leaflet_or_local_ad',
      'other'
    )
  );

alter table public.bookings
  drop constraint if exists bookings_referral_details_length_check;

alter table public.bookings
  add constraint bookings_referral_details_length_check check (
    referral_details is null or char_length(referral_details) <= 200
  );

create index if not exists bookings_referral_source_idx
  on public.bookings (referral_source);

create or replace function public.create_public_booking_parts_priced_with_referral(
  p_full_name text,
  p_phone text,
  p_email text,
  p_street_address_1 text,
  p_street_address_2 text,
  p_city text,
  p_postcode text,
  p_car_registration text,
  p_make text,
  p_model text,
  p_fuel text,
  p_engine text,
  p_year text,
  p_selected_services text[],
  p_total_price numeric,
  p_pricing_snapshot jsonb,
  p_pricing_source text,
  p_referral_source text,
  p_referral_details text default null,
  p_vehicle_model_id bigint default null,
  p_availability jsonb default '[]'::jsonb,
  p_availability_note text default null,
  p_work_notes text default null,
  p_vehicle_driveable text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_geocoded_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking jsonb;
  v_booking_id uuid;
  v_referral_details text;
begin
  if p_referral_source is null or p_referral_source not in (
    'google_search',
    'facebook',
    'instagram',
    'tiktok',
    'linkedin',
    'indeed_or_job_board',
    'friend_or_colleague',
    'existing_customer_or_partner',
    'leaflet_or_local_ad',
    'other'
  ) then
    raise exception 'Tell us how you heard about STM Motors.';
  end if;

  v_referral_details := nullif(btrim(p_referral_details), '');

  if char_length(v_referral_details) > 200 then
    raise exception 'Referral details must be 200 characters or fewer.';
  end if;

  select public.create_public_booking_parts_priced(
    p_full_name => p_full_name,
    p_phone => p_phone,
    p_email => p_email,
    p_street_address_1 => p_street_address_1,
    p_street_address_2 => p_street_address_2,
    p_city => p_city,
    p_postcode => p_postcode,
    p_car_registration => p_car_registration,
    p_make => p_make,
    p_model => p_model,
    p_fuel => p_fuel,
    p_engine => p_engine,
    p_year => p_year,
    p_selected_services => p_selected_services,
    p_total_price => p_total_price,
    p_pricing_snapshot => p_pricing_snapshot,
    p_pricing_source => p_pricing_source,
    p_vehicle_model_id => p_vehicle_model_id,
    p_availability => p_availability,
    p_availability_note => p_availability_note,
    p_work_notes => p_work_notes,
    p_vehicle_driveable => p_vehicle_driveable,
    p_latitude => p_latitude,
    p_longitude => p_longitude,
    p_geocoded_at => p_geocoded_at
  )
  into v_booking;

  v_booking_id := (v_booking->>'id')::uuid;

  update public.bookings
  set
    referral_source = p_referral_source,
    referral_details = v_referral_details
  where id = v_booking_id;

  return v_booking || jsonb_build_object(
    'referral_source', p_referral_source,
    'referral_details', v_referral_details
  );
end;
$$;

revoke all on function public.create_public_booking_parts_priced_with_referral(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text[],
  numeric,
  jsonb,
  text,
  text,
  text,
  bigint,
  jsonb,
  text,
  text,
  text,
  double precision,
  double precision,
  timestamptz
) from public, anon, authenticated;

grant execute on function public.create_public_booking_parts_priced_with_referral(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text[],
  numeric,
  jsonb,
  text,
  text,
  text,
  bigint,
  jsonb,
  text,
  text,
  text,
  double precision,
  double precision,
  timestamptz
) to service_role;
