-- Owner-reviewed draft for the standalone STM Reports project.
-- Apply only from the Reports owner control workflow or an authorized local project session.
do $$
declare existing_id uuid;
begin
  select id into existing_id
  from public.project_updates
  where title = 'STM Motors service area restriction'
    and workflow_state = 'draft'
  order by created_at desc
  limit 1
  for update;

  if existing_id is not null then
    update public.project_updates
    set summary = 'A central service-area system is being introduced so bookings and mechanic jobs are only accepted within STM Motors'' approved coverage area.',
        why_it_matters = 'This prevents out-of-area jobs from entering the system and makes future expansion easier to control.',
        category = 'Platform Improvements', status = 'in_progress', workflow_state = 'draft',
        visibility = 'management', featured = false, source_type = 'manual', deployment_status = 'local',
        updated_at = now()
    where id = existing_id and workflow_state = 'draft';
  elsif not exists (
    select 1 from public.project_updates
    where title = 'STM Motors service area restriction'
  ) then
    insert into public.project_updates (
      title, summary, why_it_matters, category, status, workflow_state,
      visibility, featured, source_type, deployment_status
    ) values (
      'STM Motors service area restriction',
      'A central service-area system is being introduced so bookings and mechanic jobs are only accepted within STM Motors'' approved coverage area.',
      'This prevents out-of-area jobs from entering the system and makes future expansion easier to control.',
      'Platform Improvements', 'in_progress', 'draft', 'management', false, 'manual', 'local'
    );
  end if;
end;
$$;
