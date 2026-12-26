-- STM Reports V1 initial management content.
-- Run only in the dedicated reporting Supabase project after confirming the project reference.
-- Re-running is safe: fixed IDs with ON CONFLICT DO NOTHING preserve owner review changes.
-- Every update starts pending approval and unpublished. Milestones remain internal-only
-- until the owner explicitly changes their visibility in /control.

begin;

do $$
begin
  if to_regclass('public.project_updates') is null
     or to_regclass('public.project_milestones') is null then
    raise exception 'Reporting schema is not ready; no seed data was inserted.';
  end if;
end;
$$;

insert into public.project_updates
  (id, title, summary, why_it_matters, internal_notes, category, status,
   workflow_state, visibility, display_order, completed_at)
values
  ('a1000000-0000-4000-8000-000000000001', 'Booking security verified',
   'A booking security improvement was applied and checked, helping protect the booking process.',
   'Customers and the business can rely on a more carefully protected booking journey.',
   '', 'Security & Reliability', 'completed', 'pending_approval', 'management', 10, date '2026-12-11'),
  ('a1000000-0000-4000-8000-000000000002', 'Customer account experience prepared',
   'An invitation-based account journey now covers registration, sign-in and password recovery.',
   'Customers have a clearer way to access and recover their accounts.',
   '', 'Customer Experience', 'completed', 'pending_approval', 'management', 20, date '2026-12-16'),
  ('a1000000-0000-4000-8000-000000000003', 'Booking flow made easier to complete',
   'The booking journey now carries vehicle details forward and makes address selection and correction easier.',
   'Customers can move through booking with less repeated entry and clearer choices.',
   '', 'Customer Experience', 'completed', 'pending_approval', 'management', 30, date '2026-12-24'),
  ('a1000000-0000-4000-8000-000000000004', 'Customer bookings linked to accounts',
   'The account work now includes a way to associate a customer’s booking with their account.',
   'This creates a foundation for customers to see their own booking information.',
   '', 'Customer Experience', 'completed', 'pending_approval', 'management', 40, date '2026-12-17'),
  ('a1000000-0000-4000-8000-000000000005', 'Pages prepared to load more efficiently',
   'The application now loads the parts needed for each journey separately.',
   'This reduces the amount of content needed at the start of a visit.',
   '', 'Platform Improvements', 'completed', 'pending_approval', 'management', 50, date '2026-12-17'),
  ('a1000000-0000-4000-8000-000000000006', 'Staff invitation journey strengthened',
   'Staff account invitations now follow a more controlled acceptance process.',
   'This helps ensure access is granted through the intended staff onboarding journey.',
   '', 'Staff Operations', 'completed', 'pending_approval', 'management', 60, date '2026-12-10'),
  ('a1000000-0000-4000-8000-000000000007', 'Booking and job changes better protected',
   'Rules around changing or removing work in progress have been strengthened.',
   'This helps preserve clear and consistent service records.',
   '', 'Security & Reliability', 'completed', 'pending_approval', 'management', 70, date '2026-12-24'),
  ('a1000000-0000-4000-8000-000000000008', 'Mechanic inspection workflow strengthened',
   'Mechanics can record inspection progress and supporting photos within clearer job boundaries.',
   'This supports more consistent inspection records for the service team.',
   '', 'Mechanic Operations', 'completed', 'pending_approval', 'management', 80, date '2026-12-25'),
  ('a1000000-0000-4000-8000-000000000009', 'Privileged staff access strengthened',
   'Additional checks now protect higher-level staff access and account deactivation.',
   'This helps keep sensitive staff actions under tighter control.',
   '', 'Security & Reliability', 'completed', 'pending_approval', 'management', 90, date '2026-12-25'),
  ('a1000000-0000-4000-8000-000000000010', 'Operational health summary prepared',
   'A first health summary has been prepared to bring selected service signals together for review.',
   'It provides a starting point for clearer operational oversight.',
   '', 'Monitoring', 'completed', 'pending_approval', 'management', 100, date '2026-12-25'),
  ('a1000000-0000-4000-8000-000000000011', 'Project reporting prepared for owner review',
   'A separate reporting space is ready for the owner to review progress, milestones and next steps.',
   'Management can receive a concise progress view once updates are approved.',
   '', 'Platform Improvements', 'completed', 'pending_approval', 'management', 110, date '2026-12-25'),
  ('a1000000-0000-4000-8000-000000000012', 'Coordinated message handling prepared',
   'Customer and team messages now have a shared, more orderly handling process prepared for release.',
   'This supports consistent communication as service activity grows.',
   '', 'Platform Improvements', 'completed', 'pending_approval', 'management', 120, date '2026-12-10'),
  ('a1000000-0000-4000-8000-000000000013', 'Selected release checks in progress',
   'Final verification is pending for selected release items.',
   'Completing these checks helps prepare recent improvements for a controlled release.',
   '', 'Security & Reliability', 'in_progress', 'pending_approval', 'management', 130, null),
  ('a1000000-0000-4000-8000-000000000014', 'Complete email delivery verification',
   'Confirm the current email delivery setup before relying on it for important account messages.',
   'This helps customers and staff receive the messages they need.',
   '', 'Platform Improvements', 'next', 'pending_approval', 'management', 140, null),
  ('a1000000-0000-4000-8000-000000000015', 'Set the scope for the next monitoring view',
   'Agree which service health information should be included in a future monitoring view.',
   'A clear scope will help keep operational reporting useful and focused.',
   '', 'Monitoring', 'next', 'pending_approval', 'management', 150, null),
  ('a1000000-0000-4000-8000-000000000016', 'Prepare coordinated message handling for release',
   'Complete the remaining release checks for the updated message handling process.',
   'This will support dependable customer and staff communication after release.',
   '', 'Platform Improvements', 'next', 'pending_approval', 'management', 160, null)
on conflict (id) do nothing;

-- Milestones have no approval workflow field in the current schema. Keep these
-- hidden from the management views until the owner reviews and changes visibility.
insert into public.project_milestones
  (id, title, description, status, target_date, completed_at, visibility, display_order)
values
  ('b1000000-0000-4000-8000-000000000001', 'Booking journey improvements',
   'Recent booking experience updates are ready for owner review.', 'completed', null, date '2026-12-24', 'internal_only', 10),
  ('b1000000-0000-4000-8000-000000000002', 'Reporting foundation ready for review',
   'The separate management reporting space is prepared for owner-led content review.', 'completed', null, date '2026-12-25', 'internal_only', 20),
  ('b1000000-0000-4000-8000-000000000003', 'Selected release verification',
   'Final verification remains pending for selected release items.', 'waiting', null, null, 'internal_only', 30)
on conflict (id) do nothing;

commit;
