# Service Area Restrictions

## Scope

One database decision function governs public booking checks, booking writes, and mechanic-job creation or reassignment. The browser receives only a serviceable boolean. Admins manage rules through `/admin/service-areas`; server-side role checks and RLS protect rule management. The migration adds database triggers so direct writes cannot bypass the restriction. Existing bookings and jobs are not rewritten.

## Initial approved coverage

Only these 15 postcode sectors are enabled by the migration:

- Kirkcaldy: KY1 1, KY1 2, KY1 3, KY2 5, KY2 6
- Thornton: KY1 4
- Glenrothes: KY6 1, KY6 2, KY7 4, KY7 5, KY7 9
- Dunfermline: KY11 4, KY11 8, KY12 0, KY12 7

No district rules are seeded. KY6 3, KY7 6 and all unmatched areas remain restricted.

## Verification state

- Full Jest: 48 suites and 389 tests passed.
- TypeScript: passed as part of the production build.
- ESLint: passed with no reported warnings or errors.
- Public and staff production builds: passed; Vite reported the existing large-bundle warning.
- `git diff --check`: passed.
- SQL fixture: not run; disposable database access was not approved/available.
- Browser verification: not run; no disposable authenticated browser environment was available.
- No production migration or deployment was performed.

Run `supabase/tests/service_area_restrictions.sql` against a disposable database with the repository's required schema baseline before deployment. Hosted behavior requires separate verification.

## Source

- `supabase/migrations/20261231010000_add_service_area_restrictions.sql`
- `supabase/tests/service_area_restrictions.sql`
- `src/lib/serviceAreas.ts`
- `src/pages/staff/ServiceAreasPage.tsx`
