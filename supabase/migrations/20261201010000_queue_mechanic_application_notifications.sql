create table public.mechanic_application_notifications (
  application_id uuid not null references public.mechanic_applications (id) on delete cascade,
  kind text not null check (kind in ('applicant', 'hr')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'failed')),
  attempts integer not null default 0,
  first_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  provider_id text,
  accepted_at timestamptz,
  last_error text,
  primary key (application_id, kind)
);

alter table public.mechanic_application_notifications enable row level security;
revoke all on public.mechanic_application_notifications from public, anon, authenticated;
grant select, insert, update on public.mechanic_application_notifications to service_role;

create index mechanic_application_notifications_due_idx
  on public.mechanic_application_notifications (next_attempt_at)
  where status = 'pending';

create function public.enqueue_mechanic_application_notifications()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.mechanic_application_notifications (application_id, kind)
  values (new.id, 'applicant'), (new.id, 'hr');
  return new;
end;
$$;

revoke execute on function public.enqueue_mechanic_application_notifications()
  from public, anon, authenticated;
grant execute on function public.enqueue_mechanic_application_notifications() to service_role;

create trigger enqueue_mechanic_application_notifications
after insert on public.mechanic_applications
for each row when (new.status = 'submitted')
execute function public.enqueue_mechanic_application_notifications();

create function public.claim_mechanic_application_notifications()
returns table (application_id uuid, kind text, attempts integer)
language plpgsql
set search_path = ''
as $$
begin
  -- Stop before Resend's 24-hour idempotency window can expire.
  update public.mechanic_application_notifications as notification
  set status = 'failed', last_error = 'retry_limit_reached'
  where notification.status = 'pending'
    and notification.next_attempt_at <= now()
    and (notification.attempts >= 8
      or notification.first_attempt_at <= now() - interval '23 hours');

  return query
  with due as (
    select notification.application_id, notification.kind
    from public.mechanic_application_notifications as notification
    where notification.status = 'pending'
      and notification.next_attempt_at <= now()
      and notification.attempts < 8
      and (notification.first_attempt_at is null
        or notification.first_attempt_at > now() - interval '23 hours')
    order by notification.next_attempt_at, notification.application_id, notification.kind
    limit 2
    for update skip locked
  )
  update public.mechanic_application_notifications as notification
  set attempts = notification.attempts + 1,
    first_attempt_at = coalesce(notification.first_attempt_at, now()),
    next_attempt_at = now() + interval '2 minutes'
  from due
  where notification.application_id = due.application_id and notification.kind = due.kind
  returning notification.application_id, notification.kind, notification.attempts;
end;
$$;

revoke execute on function public.claim_mechanic_application_notifications()
  from public, anon, authenticated;
grant execute on function public.claim_mechanic_application_notifications() to service_role;
