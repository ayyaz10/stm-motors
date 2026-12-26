-- Apply only to a dedicated Supabase project for reports.stmmotors.com.
create extension if not exists pgcrypto with schema extensions;

create table public.reporting_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_reporting_owner()
returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (
    select 1 from public.reporting_owners o
    where o.user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_reporting_owner() from public, anon;
grant execute on function public.is_reporting_owner() to authenticated;

create table public.project_settings (
  id boolean primary key default true check (id),
  project_title text not null default 'Project Progress',
  overall_status text not null default 'In progress' check (overall_status in ('On track','In progress','Waiting','At risk','Complete')),
  reporting_level text not null default 'minimal' check (reporting_level in ('minimal','standard','detailed')),
  progress_mode text not null default 'automatic' check (progress_mode in ('automatic','manual')),
  manual_progress integer check (manual_progress between 0 and 100),
  visible_sections jsonb not null default '{"overall":true,"recent":true,"completed":true,"inProgress":true,"next":true,"blockers":false,"milestones":true,"timeline":true}'::jsonb,
  show_last_updated boolean not null default true,
  accent_color text not null default '#315b50' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz not null default now(),
  check (progress_mode <> 'manual' or manual_progress is not null)
);
insert into public.project_settings(id) values (true) on conflict do nothing;

create table public.project_updates (
  id uuid primary key default extensions.gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  summary text not null check (length(trim(summary)) between 1 and 500),
  why_it_matters text not null default '' check (length(why_it_matters) <= 500),
  internal_notes text not null default '',
  category text not null default 'Platform',
  status text not null default 'in_progress' check (status in ('completed','in_progress','next')),
  workflow_state text not null default 'draft' check (workflow_state in ('draft','pending_approval','approved','published','archived')),
  visibility text not null default 'management' check (visibility in ('management','internal_only')),
  priority integer not null default 0,
  featured boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at date,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.progress_categories (
  id uuid primary key default extensions.gen_random_uuid(),
  label text not null check (length(trim(label)) between 1 and 80),
  progress integer not null default 0 check (progress between 0 and 100),
  enabled boolean not null default false,
  display_order integer not null default 0
);

create table public.project_milestones (
  id uuid primary key default extensions.gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  description text not null default '' check (length(description) <= 500),
  status text not null default 'planned' check (status in ('planned','in_progress','completed','waiting')),
  target_date date,
  completed_at date,
  visibility text not null default 'internal_only' check (visibility in ('management','internal_only')),
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.project_blockers (
  id uuid primary key default extensions.gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  explanation text not null check (length(trim(explanation)) between 1 and 500),
  internal_notes text not null default '',
  category text not null default 'Platform',
  severity text not null default 'medium' check (severity in ('low','medium','high')),
  status text not null default 'waiting' check (status in ('waiting','in_progress','resolved')),
  approved_for_management boolean not null default false,
  visibility text not null default 'internal_only' check (visibility in ('management','internal_only')),
  created_at timestamptz not null default now(),
  resolved_at date
);

create table public.reporting_audit (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid not null default auth.uid() references auth.users(id),
  action text not null check (action in ('published','unpublished','archived','settings_updated')),
  entity_type text not null check (entity_type in ('update','milestone','blocker','settings')),
  entity_id uuid,
  occurred_at timestamptz not null default now(),
  public_snapshot jsonb not null default '{}'::jsonb
);

alter table public.reporting_owners enable row level security;
alter table public.project_settings enable row level security;
alter table public.project_updates enable row level security;
alter table public.progress_categories enable row level security;
alter table public.project_milestones enable row level security;
alter table public.project_blockers enable row level security;
alter table public.reporting_audit enable row level security;

create policy owner_read on public.reporting_owners for select to authenticated using (user_id = auth.uid());
create policy owner_all_settings on public.project_settings for all to authenticated using (public.is_reporting_owner()) with check (public.is_reporting_owner());
create policy owner_all_updates on public.project_updates for all to authenticated using (public.is_reporting_owner()) with check (public.is_reporting_owner());
create policy owner_all_categories on public.progress_categories for all to authenticated using (public.is_reporting_owner()) with check (public.is_reporting_owner());
create policy owner_all_milestones on public.project_milestones for all to authenticated using (public.is_reporting_owner()) with check (public.is_reporting_owner());
create policy owner_all_blockers on public.project_blockers for all to authenticated using (public.is_reporting_owner()) with check (public.is_reporting_owner());
create policy owner_audit_read on public.reporting_audit for select to authenticated using (public.is_reporting_owner());
create policy owner_audit_insert on public.reporting_audit for insert to authenticated with check (public.is_reporting_owner() and actor_id = auth.uid());

revoke all on public.reporting_owners, public.project_settings, public.project_updates, public.progress_categories, public.project_milestones, public.project_blockers, public.reporting_audit from public, anon, authenticated;
grant select on public.reporting_owners to authenticated;
grant select, insert, update, delete on public.project_settings, public.project_updates, public.progress_categories, public.project_milestones, public.project_blockers to authenticated;
grant select, insert on public.reporting_audit to authenticated;

-- Explicit projection: no internal_notes, workflow metadata, or owner records.
create or replace view public.published_project_report with (security_barrier = true) as
select
  s.project_title, s.overall_status, s.reporting_level, s.progress_mode,
  case when s.progress_mode = 'manual' then s.manual_progress else null end as manual_progress,
  s.visible_sections, s.show_last_updated, s.accent_color, s.updated_at as settings_updated_at,
  u.id, u.title, u.summary, u.why_it_matters, u.category, u.status,
  u.featured, u.priority, u.display_order, u.created_at, u.completed_at, u.published_at
from public.project_settings s
left join public.project_updates u on u.workflow_state = 'published' and u.visibility = 'management'
where s.id = true;
grant select on public.published_project_report to anon, authenticated;

create or replace view public.published_project_milestones with (security_barrier = true) as
select id, title, description, status, target_date, completed_at, display_order
from public.project_milestones where visibility = 'management';
grant select on public.published_project_milestones to anon, authenticated;

create or replace view public.published_project_blockers with (security_barrier = true) as
select id, title, explanation, category, severity, status, created_at, resolved_at
from public.project_blockers
where approved_for_management and visibility = 'management' and status <> 'resolved';
grant select on public.published_project_blockers to anon, authenticated;

create or replace view public.published_progress_categories with (security_barrier = true) as
select id, label, progress, display_order from public.progress_categories where enabled;
grant select on public.published_progress_categories to anon, authenticated;

-- No direct client access to the owner allowlist or internal source tables.
revoke all on public.published_project_report, public.published_project_milestones, public.published_project_blockers, public.published_progress_categories from public, anon, authenticated;
grant select on public.published_project_report, public.published_project_milestones, public.published_project_blockers, public.published_progress_categories to anon, authenticated;
