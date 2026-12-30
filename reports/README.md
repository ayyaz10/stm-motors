# STM Motors Project Reporting V1

See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for the shared UI tokens and component patterns used by the public report and owner workspace.

This folder is an independent React, TypeScript and Vite application for `reports.stmmotors.com`. It is not routed through the main STM Motors hostname switch or staff portal. The build output is `dist/`, deployed to its own Hostinger document root with the included SPA fallback.

## Local setup

1. Create a dedicated Supabase project for reporting. Do not point this app at the customer or staff project.
2. Apply `migrations/001_reporting_platform.sql` to that reporting project.
3. Apply `migrations/002_draft_ingest.sql` if the owner-reviewed draft intake is part of the deployment.
4. Apply `migrations/003_date_time_visibility.sql` after the reporting platform and draft-ingest migrations to enable date/time controls.
5. Apply `migrations/004_update_source_type.sql` to enable private Historical, Automated, and Manual source labels.
6. Apply `migrations/005_isolate_test_updates.sql` to add Test classification and enforce public-view exclusion, then `migrations/006_audited_test_deletion.sql` to add owner-only audited deletion and remove only the known `reports-test-001` record if present.
7. Apply `migrations/007_public_display_limits.sql` to configure owner-only section limits.
8. Apply `migrations/008_owner_json_imports.sql` only to the dedicated Reports project after reviewing its existing schema. It adds owner-only transactional JSON import and private batch provenance; do not apply it to the main STM Motors project.
9. Apply `migrations/009_product_deployment_status.sql` after migration 008. It adds private owner-only Product deployment status and extends owner JSON import validation without changing the public view.
10. Keep public signup disabled and create the project owner's Auth account through the trusted dashboard.
11. Add that account's UUID to `public.reporting_owners` from the trusted SQL editor: `insert into public.reporting_owners(user_id) values ('OWNER_AUTH_USER_UUID');`. Never put the UUID or credentials in the browser bundle or this repository.
12. Copy `.env.example` to `.env.local` and set the reporting project's URL and publishable/anon key. Only the public key belongs in this frontend; database views and RLS enforce access.
13. Run `npm install`, `npm run dev`, `npm run build`, or `npm run preview` from this directory.

The owner allowlist is a database authorization boundary. `/control` checks the owner RPC for navigation, while RLS independently denies every control-table operation for non-owners. STM staff and admin roles have no special access. Do not add a service-role key to this app.

## Routes

- `/` - published management report, readable without signing in.
- `/control` - owner sign-in and control panel.
- `/control/updates` - update editor route, requires owner session.
- `/control/import-updates` - owner-only JSON import with validation, preview, duplicate skipping, and transactional Draft creation.
- `/control/preview` - owner-only preview with hidden and unpublished material.

The control panel shows Historical, Automated, Manual, and Test source badges and filters, plus an Unclassified filter for legacy rows whose origin is unknown. Test records are marked with a red TEST badge, cannot use the standard workflow actions or appear in the public view, and can be archived or permanently deleted. Deletion is available only for Test rows, is rechecked by an owner-only database function, and keeps a private audit snapshot of title and provenance. The interface lists affected titles, asks for confirmation, and requires typing the exact affected count. Historical, Automated, and Manual records remain archive-only. Select-all applies to the currently filtered rows. Source labels remain private. Report-level date/time defaults and per-item date/time overrides control only public presentation. The owner update list has compact Date and Time selectors for Inherit, Show, or Hide; each selection saves immediately, rolls back with an error notice if persistence fails, and leaves publication state unchanged. Existing bulk date/time actions remain available. Owners continue to see the source timestamps in private control. Nothing is auto-published.

Import Updates accepts a small `{"updates":[...]}` payload. The owner page validates every row and previews the complete batch before import. Existing external event IDs are skipped; the owner-only backend validates the batch again and writes new rows as management-visible Manual Drafts in one transaction. Private batch provenance is retained without storing raw JSON. Test event IDs are rejected, and public views continue to exclude imported Drafts and internal notes.

## Data model and publication

Migration 001 creates `project_settings`, `project_updates`, `progress_categories`, `project_milestones`, `project_blockers`, `reporting_owners`, and `reporting_audit`. Migration 003 adds global date/time defaults, optional completion time, and inherited/show/hide visibility overrides for updates and milestone dates. Migration 004 adds a private source label to updates. Migration 005 adds Test. Rows with ordinary ingest provenance are Automated; only explicit event IDs beginning `reports-test-` can be Test. Owner-created rows are Manual. Older rows without known provenance stay Unclassified until the owner confirms their origin. The public database view excludes Test rows regardless of workflow state and omits source/provenance fields. Migration 005 archives only the known `reports-test-001` record; migration 006 removes that same record after writing a private audit snapshot.

Publication state is independent from work status. Draft → Submit for approval → Pending approval → Approve → Approved → Publish → Published. Pending approval and Approved can each return to Draft with Return for editing. Published can be unpublished to Draft. Any non-Test, non-Archived update can be archived; there is no Restore action in the current control panel. Row and bulk actions share the same eligibility model. With mixed selections, each available bulk action shows its eligible count, changes only eligible rows, and leaves the other selected rows unchanged. Bulk workflow changes are confirmed with the affected count. Public access uses explicit `published_project_report`, `published_project_milestones`, `published_project_blockers`, and `published_progress_categories` views. The update view selects only published management fields; internal notes, workflow state, owner records, and audit records are absent. Test updates are excluded by the database view regardless of workflow state. Permanent Test deletion writes a private provenance snapshot and removes the source row atomically; the RPC verifies the reporting owner and ignores IDs whose source is not Test. Date/time components in public views are null or reduced according to effective visibility; exact owner timestamps remain in the protected tables. Blockers need management visibility and explicit approval, and resolved blockers are excluded. Milestones default to internal-only.

Automatic progress is completed published updates divided by all published updates. Manual mode uses the configured 0-100 percentage. Minimal detail is the default; category progress appears only when enabled and the report level is above Minimal. Blockers are hidden by default.

`reporting_audit` records the authenticated actor, action, time, and public-content snapshot for publication changes. It is an owner-only record of reporting decisions, not an application or developer log.

## Local acceptance

Run from the repository root:

```powershell
npm test -- --runInBand reports/src/report-model.test.ts reports/src/report-draft-handler.test.ts reports/src/control-model.test.ts
npx eslint reports/src reports/supabase/functions/report-draft-ingest
npm run build --prefix reports
git diff --check
```

`tests/publication_isolation.sql` is a rollback-only acceptance fixture for a disposable dedicated reporting project. It checks public projections, timestamp masking and per-item overrides, unpublished/internal/archived/Test exclusion, milestone and blocker visibility, internal-note omission, owner read/write access, owner-only Test deletion and private audit, non-owner denial, staff-shaped claims denial, and anonymous control denial. It requires Supabase Auth schema and roles. Run it only after migrations 001 through 007 have been applied to a disposable project. Do not run against a shared or production database.

## Deployment preparation: `reports.stmmotors.com`

Complete these steps manually during an approved release. No production configuration or service has been changed by preparing this checklist.

1. **Dedicated Supabase project:** create a separate project exclusively for reporting. Do not reuse STM Motors customer/staff Auth, database, roles, or service credentials. Keep public signup disabled.
2. **Auth URL:** set the Auth Site URL to `https://reports.stmmotors.com`. The current password sign-in flow does not use a callback. If Supabase requires an allowed redirect entry, add the exact URL `https://reports.stmmotors.com/`; add any future recovery/callback URL only when that flow is implemented and tested.
3. **Environment:** configure `VITE_REPORTS_SUPABASE_URL` and `VITE_REPORTS_SUPABASE_ANON_KEY` at build time from the dedicated reporting project. The latter may be the project's public publishable/anon key. No service-role or secret key may be used in the frontend.
4. **Migrations:** in Supabase Dashboard, open the dedicated reporting project and verify its project reference before opening **SQL Editor -> New query**. Apply `migrations/001_reporting_platform.sql`, then `migrations/002_draft_ingest.sql`, `migrations/003_date_time_visibility.sql`, `migrations/004_update_source_type.sql`, `migrations/005_isolate_test_updates.sql`, `migrations/006_audited_test_deletion.sql`, `migrations/007_public_display_limits.sql`, `migrations/008_owner_json_imports.sql`, and `migrations/009_product_deployment_status.sql` in order, skipping only migrations already verified in the dedicated schema. Migration 006 permanently removes only the exact known `reports-test-001` event after it has been classified as Test, and retains a private audit snapshot. Migration 007 stores owner-configured per-section public display limits and exposes those settings through the existing safe public report view; it does not alter publication eligibility. Do not run these against the main STM project. Confirm all expected tables, four `published_*` views, owner policies/grants, visibility/source columns, owner-only deletion function, private deletion audit, and Test-excluding public view exist before building the public app. Run `tests/publication_isolation.sql` only against a disposable project; otherwise use a separate disposable clone for fixture execution.
5. **Owner allowlist:** with signup still disabled, create the dedicated owner account through the trusted Supabase dashboard. Record its UUID securely, then insert that UUID into `public.reporting_owners` through the trusted SQL editor. Verify `is_reporting_owner()` returns true for that account and false for a second authenticated account. Do not create or store credentials in this repository.
6. **Build and upload:** in PowerShell, set the two variables for the dedicated project in the current shell, then build. Keep the values out of repository files and shell history where practical; the URL and public key are compiled into the static app, so use only the public publishable/anon key.

   ```powershell
   $env:VITE_REPORTS_SUPABASE_URL = 'https://<reporting-project-ref>.supabase.co'
   $env:VITE_REPORTS_SUPABASE_ANON_KEY = '<reporting-project-publishable-or-anon-key>'
   npm run build --prefix reports
   ```

   In Hostinger, point `reports.stmmotors.com` to a separate document root, such as that subdomain's own `public_html`. Upload the contents of `reports/dist/`, including `.htaccess`; do not point the subdomain at the main site's root. Rebuild `dist/` after changing either variable.
7. **SPA fallback:** retain the included `public/.htaccess` in `dist/`. It serves existing files normally and routes non-file paths to `index.html`, so `/control`, `/control/updates`, and `/control/preview` load directly. Hostinger must have Apache `mod_rewrite` enabled and permit the directory `.htaccess` rules.
8. **Backup and rollback:** before upload, save the current document-root contents and a copy/hash of the new build. If smoke tests fail, restore the saved previous files. Keep database rollback separate: this is a new dedicated project, and application rollback should restore the prior static build; do not drop or reset database objects. Prefer a forward-only schema fix if an already-used schema must be corrected.
9. **Post-deploy smoke tests:** verify `/` and all three control paths return the app and assets load; logged-out control shows sign-in; published content appears; draft, internal-only, archived, Test, unapproved blocker, hidden milestone, and internal notes do not appear publicly; non-owner and staff-shaped identities cannot read or write control data; the allowlisted owner can sign in and save a draft; publishing an approved item makes only its approved fields public; sign-out returns to the owner sign-in screen.

## Future developer dashboard boundary

`dev.stmmotors.com` remains a separate future application with its own data store, authentication boundary, and deployment. This reporting app does not read technical logs, security findings, or developer data. Any later integration must publish reviewed management content through a separately authenticated path.

## Automated development report drafts

`supabase/functions/report-draft-ingest/` accepts a small, exact management-update payload from the manually triggered GitHub Actions workflow in `.github/workflows/reports-draft.yml`. It calls the dedicated reporting project's `ingest_reporting_draft` database function. The workflow is separate from service, staff, marketplace, build and deployment workflows; it is not run for every commit.

The function accepts only the stable `external_event_id`, title, summary, impact, category, status, completion date, source repository and source reference. Event IDs beginning `reports-test-` are reserved explicit test markers; ordinary GitHub event IDs remain Automated. It rejects extra fields, invalid values, oversized bodies and management copy containing common implementation terms. `external_event_id` is the retry key. Repeating it updates the same row only while that row is still a draft or awaiting approval. An approved, published or archived row is protected and returns a conflict. New and updated records always return to `pending_approval`; the endpoint never publishes content. Internal notes are not accepted. Source repository/reference metadata stays in owner control and is excluded from all published view columns.

### Owner setup (dedicated reporting project only)

1. For a newly provisioned dedicated Reports project, apply migrations 001 through 006 in order and verify the schema before deployment. For current project `qvjlickszddypodekbwb`, schema effects for 001-002 were already present and 003-006 were applied on 2026-12-27. Its migration ledger table is absent; inspect schema effects before any future migration and never reapply blindly. Migration 006 removed only `reports-test-001` after it was archived as Test and wrote one private audit row. Do not run these migrations against the main STM Motors project.
2. `report-draft-ingest` is active on the dedicated project at version 6 with JWT verification disabled and custom-secret authentication enabled. The configured secret names include `STM_REPORTS_INGEST_SECRET` and `REPORTS_ALLOWED_SOURCE_REPOSITORY`; values must remain private. If deploying a later function version, use only the dedicated project. The function validates `x-reports-ingest-secret`, and the GitHub workflow sends that header. Do not add `Bearer ` or surrounding whitespace to the secret value. The function uses that project's standard `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` runtime secrets; these remain server-side and must never be added to GitHub, frontend variables, workflow YAML or repository files.
3. In GitHub repository settings, add Actions secret `STM_REPORTS_INGEST_SECRET` with the same ingest value configured in the Reports project function secrets. Add Actions variable `REPORTS_INGEST_URL` set to `https://<reporting-project-ref>.supabase.co/functions/v1/report-draft-ingest`. The workflow sends the secret only as `x-reports-ingest-secret`; it does not use the Supabase anon key. Do not put the secret in an Actions variable.
4. Manually run **Create Reports draft** from Actions with a management-safe sample, a stable event ID, a source reference and a supported status. Confirm it appears as pending approval in `/control` and its source appears only in owner control. Run it again with the same event ID to confirm one pending row is updated. Confirm the public report remains unchanged until the owner approves and publishes through `/control`.
5. To stop intake, remove or rotate `STM_REPORTS_INGEST_SECRET` in both GitHub Actions and the dedicated Reports project function secrets, or disable the function there. Restore intake only after both values match again. Existing report reads and owner publishing are independent of this endpoint.

Request and validation tests are in `src/report-draft-handler.test.ts`. `tests/draft_ingest_isolation.sql` is a rollback-only fixture for a disposable reporting database after migrations 001 through 005; it must not be run against the main STM project. `tests/publication_isolation.sql` requires migrations 001 through 006 and was not run against the live project. Live catalog checks confirmed one owner allowlist row references an Auth user, public view privacy, RLS grants, one visible published update, Test exclusion, and one private audit row. The owner’s authenticated browser session and the disposable SQL fixture remain unverified. Automated drafts still require owner review for accuracy and publication.
## Private Product deployment status

Each owner update has an independent product deployment status: `local`, `in_development`, `ready_for_deployment`, `deployed`, or `live_verified`. Existing records receive `local`; no state is inferred from work status, publication state, branch, or source. Owners can change the status in each update row or editor, filter it alongside existing source/publication filters, and apply a confirmed bulk change to selected eligible non-Test records. Status-only edits preserve publication state. JSON import accepts the same field and defaults omitted values to `local`; imported rows remain Drafts. The field stays private: migration 009 does not add it to any public view, and the public UI/payload do not include it.
