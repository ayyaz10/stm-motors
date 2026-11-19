create table if not exists public.dvsa_lookup_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default now()
);

create index if not exists dvsa_lookup_rate_limits_updated_at_idx on public.dvsa_lookup_rate_limits (updated_at);
alter table public.dvsa_lookup_rate_limits enable row level security;
revoke all on public.dvsa_lookup_rate_limits from public, anon, authenticated;
grant all on public.dvsa_lookup_rate_limits to service_role;

create or replace function public.consume_dvsa_lookup_rate_limit(p_ip_hash text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security invoker set search_path = public as $$
declare request_count_now integer;
begin
  delete from public.dvsa_lookup_rate_limits where updated_at < now() - interval '1 day';
  insert into public.dvsa_lookup_rate_limits (ip_hash, window_started_at, request_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
    set window_started_at = case when public.dvsa_lookup_rate_limits.window_started_at + make_interval(secs => p_window_seconds) <= now() then now() else public.dvsa_lookup_rate_limits.window_started_at end,
        request_count = case when public.dvsa_lookup_rate_limits.window_started_at + make_interval(secs => p_window_seconds) <= now() then 1 else public.dvsa_lookup_rate_limits.request_count + 1 end,
        updated_at = now()
  returning request_count into request_count_now;
  return request_count_now <= p_limit;
end;
$$;

revoke all on function public.consume_dvsa_lookup_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_dvsa_lookup_rate_limit(text, integer, integer) to service_role;
