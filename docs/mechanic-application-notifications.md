# Mechanic application notifications

The For Mechanics form submits a stable application ID to `submit-mechanic-application`. The function validates the application and reCAPTCHA, applies the existing submission limit, and saves the application. A database trigger inserts its applicant and HR jobs in the same transaction. Existing applications are left alone. The original success screen still reflects the application save.

The applicant gets **STM Motors — Mechanic Application Received**, with a first-name greeting and the next steps. **New Mechanic Application — [Applicant Name]** goes to `hr@stmmotors.com` with the contact and coverage details, supplied qualifications, work types, services, and submission time. Its link opens the authenticated staff application list. Both templates include HTML and plain text.

## Deployment

1. Keep the existing `RESEND_API_KEY` and `CONTACT_RECAPTCHA_SECRET`. Confirm that `MECHANIC_APPLICATION_FROM_EMAIL` contains the existing verified Resend sender. The worker can also use an explicitly configured `MARKETPLACE_FROM_EMAIL` or `CONTACT_FORM_FROM_EMAIL`. The HR address is fixed in server code.
2. Generate a random worker secret (for example, 32 random bytes encoded as hex). Set it as the Edge Function secret `MECHANIC_NOTIFICATION_WORKER_SECRET`. In Supabase Vault, store that same value under `mechanic_notification_worker_secret`, and store the project's HTTPS base URL under `mechanic_notification_project_url` without a trailing slash. Enter the values through the project's secret settings.
3. Apply migration `20261201010000_queue_mechanic_application_notifications.sql` in the target Supabase project, then deploy both functions. If the old function emails HR directly, pause submissions during this cutover to avoid overlapping HR sends.

   ```bash
   npx supabase functions deploy submit-mechanic-application
   npx supabase functions deploy send-mechanic-application-notifications --no-verify-jwt
   ```

   The worker authenticates the `x-notification-worker-secret` header and takes no recipient or message parameters. Keep the worker secret server-side.

4. Enable Supabase Cron (`pg_cron`) and `pg_net` in the target project. After both functions are deployed, schedule the worker from the SQL editor as a privileged database operator.

   ```sql
   select cron.schedule(
     'send-mechanic-application-notifications',
     '* * * * *',
     $job$
     select net.http_post(
       url := project.decrypted_secret || '/functions/v1/send-mechanic-application-notifications',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'x-notification-worker-secret', worker.decrypted_secret
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 65000
     )
     from vault.decrypted_secrets as project
     cross join vault.decrypted_secrets as worker
     where project.name = 'mechanic_notification_project_url'
       and worker.name = 'mechanic_notification_worker_secret';
     $job$
   );
   ```

## Verify and monitor

Submit a valid application in staging using a controlled applicant inbox. Coordinate HR inbox verification separately because staging also uses the fixed HR recipient. Confirm the success screen, the row in the staff portal, and two queue rows. Inspect the worker and Cron run history and check counts with a privileged database role.

```sql
select kind, status, last_error, count(*)
from public.mechanic_application_notifications
group by kind, status, last_error
order by kind, status, last_error;
```

The worker processes up to two due jobs per run. A two-minute claim lease allows recovery after interrupted execution. Transient failures back off from one minute and stop after eight attempts or 23 hours from the initial claim, within Resend's 24-hour key window. If sender configuration is missing, jobs stay pending until configuration is restored. Investigate old pending jobs and terminal failures. Before manually replaying a failed job, check Resend for an earlier acceptance, especially once its idempotency window has elapsed.

`accepted` means Resend returned a message ID. This workflow records provider acceptance. Check Resend or the controlled recipient inbox to verify delivery.

For local checks, run `deno test --allow-env supabase/functions/_shared/mechanic-application-notifications_test.ts`. Run `supabase/tests/mechanic_application_notifications.sql` against a disposable database with the relevant migrations applied. These tests use fixtures and mock provider calls.
