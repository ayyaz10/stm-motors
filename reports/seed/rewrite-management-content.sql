-- Refresh existing STM Reports management copy without changing publication state.
-- The fixed IDs match reports/seed/initial-management-content.sql.
-- This updates only titles, summaries, rationale, categories and progress status.
-- workflow_state, visibility, published_at, completion dates and ordering are preserved.
-- Run only in the dedicated reporting Supabase project after checking the project reference.

begin;

do $$
declare
  target_count integer;
begin
  select count(*) into target_count
  from public.project_updates
  where id in (
    'a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002',
    'a1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004',
    'a1000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000006',
    'a1000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000008',
    'a1000000-0000-4000-8000-000000000009', 'a1000000-0000-4000-8000-000000000010',
    'a1000000-0000-4000-8000-000000000011', 'a1000000-0000-4000-8000-000000000012',
    'a1000000-0000-4000-8000-000000000013', 'a1000000-0000-4000-8000-000000000014',
    'a1000000-0000-4000-8000-000000000015', 'a1000000-0000-4000-8000-000000000016'
  );
  if target_count <> 16 then
    raise exception 'Expected all 16 seeded updates in the dedicated reporting project; no content was changed.';
  end if;
end;
$$;

update public.project_updates set
  title = 'Booking protection checked after release',
  summary = 'The booking service was checked after its access protections were updated. A customer booking was then completed and confirmed successfully.',
  why_it_matters = 'Customers could complete a booking while the business kept tighter control over booking records.',
  category = 'Security & Reliability', status = 'completed'
where id = 'a1000000-0000-4000-8000-000000000001';

update public.project_updates set
  title = 'Customer account and recovery journey prepared',
  summary = 'An invitation-based customer account journey now covers sign-in, accepting an invitation and recovering account access. The updated journey still needs its release checks before customers can use it.',
  why_it_matters = 'Customers will have a clearer way to access their account without using staff accounts.',
  category = 'Customer Experience', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000002';

update public.project_updates set
  title = 'Vehicle details carry through booking',
  summary = 'After vehicle identification, customers can move straight to choosing a service. Address lookup fills the booking address, and the registration stays fixed unless the customer chooses to change the vehicle.',
  why_it_matters = 'This reduces repeated entry and helps prevent a booking being made for the wrong vehicle.',
  category = 'Customer Experience', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000003';

update public.project_updates set
  title = 'Customer bookings can be linked to accounts',
  summary = 'The account work now includes a way to link a booking to the customer who made it. The customer booking experience still needs release verification.',
  why_it_matters = 'This is a foundation for showing customers their own booking information.',
  category = 'Customer Experience', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000004';

update public.project_updates set
  title = 'Pages download less at startup',
  summary = 'The updated site loads each area when it is needed instead of downloading every screen at the start. This reduces the initial download; live performance still needs confirmation.',
  why_it_matters = 'Customers and staff have less to wait for before beginning their journey.',
  category = 'Platform Improvements', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000005';

update public.project_updates set
  title = 'Staff invitations need the right person to accept',
  summary = 'The updated invitation journey checks that the invited person accepts through the matching account before access is activated. The release is still awaiting final checks.',
  why_it_matters = 'This reduces the chance of access being granted to the wrong account.',
  category = 'Staff Operations', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000006';

update public.project_updates set
  title = 'Only eligible unstarted jobs can be removed',
  summary = 'The prepared change only allows eligible unstarted jobs to be removed from the active schedule. Completed service records and the booking stay in place; final release checks are still pending.',
  why_it_matters = 'Staff can correct unstarted work while completed service records remain protected.',
  category = 'Security & Reliability', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000007';

update public.project_updates set
  title = 'Inspection updates are limited to open assigned jobs',
  summary = 'The prepared change lets mechanics update findings and photos only for jobs assigned to them that are still open. Those records are locked after completion or cancellation; release checks are still outstanding.',
  why_it_matters = 'This helps keep inspection evidence tied to the correct job and preserves it after work is closed.',
  category = 'Mechanic Operations', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000008';

update public.project_updates set
  title = 'Higher-level staff access has extra checks',
  summary = 'The updated staff access process adds stronger sign-in checks for sensitive administration and a controlled way to deactivate access. The changes still need release verification.',
  why_it_matters = 'Sensitive staff actions receive an additional safeguard.',
  category = 'Security & Reliability', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000009';

update public.project_updates set
  title = 'A first operations overview is prepared',
  summary = 'A first summary brings together checks for booking and email processes. It is still awaiting release verification, and no wider monitoring view has been approved.',
  why_it_matters = 'It gives the team a starting point for spotting service issues sooner.',
  category = 'Monitoring', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000010';

update public.project_updates set
  title = 'Management reporting separates public updates from drafts',
  summary = 'The owner can review drafts and preview the management report separately. Updates stay hidden from management until they are approved and published.',
  why_it_matters = 'Management receives reviewed progress without seeing private working notes or unapproved updates.',
  category = 'Platform Improvements', status = 'completed'
where id = 'a1000000-0000-4000-8000-000000000011';

update public.project_updates set
  title = 'Customer and team messages are being brought together',
  summary = 'Booking, contact and marketplace messages now have a shared handling process in the prepared release. Its booking connection and final release checks are still open.',
  why_it_matters = 'A consistent process can help important customer and team messages reach the right next step.',
  category = 'Platform Improvements', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000012';

update public.project_updates set
  title = 'Selected improvements still need release checks',
  summary = 'The customer account, inspection and staff access changes have not cleared their final release checks. They remain in progress until rollout is confirmed.',
  why_it_matters = 'This keeps the report clear about what is ready for customers and what is not yet confirmed.',
  category = 'Security & Reliability', status = 'in_progress'
where id = 'a1000000-0000-4000-8000-000000000013';

update public.project_updates set
  title = 'Confirm reliable account email delivery',
  summary = 'A password-recovery email arrived, but Gmail marked it as spam and displayed a warning. Check the remaining delivery evidence before relying on account emails.',
  why_it_matters = 'Customers need to receive account invitations and recovery messages when they request them.',
  category = 'Platform Improvements', status = 'next'
where id = 'a1000000-0000-4000-8000-000000000014';

update public.project_updates set
  title = 'Decide what monitoring to add next',
  summary = 'A first operations summary is prepared, but no wider monitoring view has been approved. Agree whether more is needed and what it should show before adding it to the roadmap.',
  why_it_matters = 'This keeps future monitoring focused on information the team actually needs.',
  category = 'Monitoring', status = 'next'
where id = 'a1000000-0000-4000-8000-000000000015';

update public.project_updates set
  title = 'Finish checks for coordinated customer messages',
  summary = 'The updated message process still needs checks against the existing booking setup and delivery service before release. It is not yet ready to rely on in the live service.',
  why_it_matters = 'Completing these checks helps protect important customer and staff communication.',
  category = 'Platform Improvements', status = 'next'
where id = 'a1000000-0000-4000-8000-000000000016';

update public.project_milestones set
  title = 'Booking journey changes',
  description = 'Vehicle details carry through to service selection, and address lookup fills the booking address while allowing customers to correct it.',
  status = 'completed'
where id = 'b1000000-0000-4000-8000-000000000001';

update public.project_milestones set
  title = 'Owner review of the reporting page',
  description = 'The owner can review drafts, preview the management view and decide which updates to publish.',
  status = 'completed'
where id = 'b1000000-0000-4000-8000-000000000002';

update public.project_milestones set
  title = 'Final release checks for selected improvements',
  description = 'Some customer and staff improvements still need final verification before their rollout can be confirmed.',
  status = 'waiting'
where id = 'b1000000-0000-4000-8000-000000000003';

commit;
