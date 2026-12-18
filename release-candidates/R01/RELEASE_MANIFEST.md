# R01 — Frontend Improvements Release Candidate

## Candidate identity

- Product version: `1.0.0-rc.1`, following the repository's prerelease numbering policy.
- Branch: `release/1.0.0-rc.1`.
- Baseline: `51ff201fe9982a23b90fdf12554fa29ab63f8637` (`main`). GitHub's read-only ref comparison confirmed remote `main` matches this SHA (ahead 0, behind 0); no remote release branch exists. Direct `git ls-remote` was blocked by network access.
- Worktree: `C:\Users\Ayyaz\AppData\Local\Temp\stm-autotrader-r01`.
- Candidate commit: prepared locally after review; not pushed. Resolve its SHA with `git rev-parse HEAD`.

## Release manifest

Approved scope:

- B01: mobile postcode finder.
- B03: long address wrapping.
- B04: independent quotation forms.
- F03: mechanic application address finder.
- F04: vehicle manufacturing year from DVSA data.
- T02: route-level JavaScript splitting.

Included files:

- `package.json`, `package-lock.json` — product version `1.0.0-rc.1`.
- `src/App.tsx`, `src/MarketplaceApp.tsx`, `src/StaffApp.tsx`, `src/components/RouteLoadingFallback.tsx` — lazy route imports and loading fallback.
- `src/pages/HomePage.tsx`, `src/pages/HomePage.test.tsx`, `src/components/public/AddressAutocomplete.tsx` — independent quote state, mobile address lookup and address wrapping.
- `src/pages/MechanicApplicationPage.tsx`, `src/pages/MechanicApplicationPage.test.tsx` — mechanic application address lookup.
- `src/pages/CarSelectionPage.tsx`, `src/pages/CarSelectionPage.postcode.test.tsx`, `src/components/forms/CarDetailsForm.tsx`, `src/components/forms/CarDetailsForm.test.tsx` — DVSA manufacture year handling.
- `release-candidates/R01/RELEASE_MANIFEST.md` — this evidence and procedure record.

The diff was reviewed against the approved scope and passes `git diff --check`. No Customer Portal implementation, T04 logging, mechanic residency/right-to-work fields, password recovery, duplicate-application changes, email/backend changes, schema changes or migrations were included. Shared files were transplanted selectively.

## Compatibility and live checks

R01 adds no schema, RPC or Edge Function change. F03 reuses the existing `loqate-address-lookup` request path and F04 consumes the established DVSA `manufactureDate` field through the existing `hyper-processor` client. Source-level request and response handling was reviewed. Live endpoint preflight results and the unresolved REST metadata 401 are recorded below.

Live checks were read-only: Auth health GET and Supabase Edge Function OPTIONS requests only. No business lookup, user data fetch, POST submission, database write, migration or production change was made. Edge preflight confirms gateway/CORS reachability only; it does not verify deployed function implementation or its response payload. Hostinger deployment identity and backup state remain unavailable from this environment.


## Tests and production build

- Focused regressions: 4 suites, 37 tests passed (homepage, mechanic application, vehicle postcode selection, car details form).
- Full regression suite: 35 suites, 279 tests passed in the preceding R01 preparation run.
- `npm run lint`: passed.
- Production-configured `npm run build`: passed TypeScript, public build, staff-mode build, and required staff output validation.
- Read-only configuration source: `F:\git_repos\car\stm-autotrader\.env.local`. The three public values `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_RECAPTCHA_SITE_KEY` were present and validated in memory. The anon key format/role was confirmed public. The file did not specify `VITE_SITE_MODE`; the build set only that requested value to `auto`, matching the repository's production default. No unrelated environment variables were copied, no config values were printed or written to the candidate, and no service-role key was used.
- The production public and staff artifacts compile the three public settings; the public bundle also compiles runtime `auto` host selection for `stmmotors.com` and `stmmotors.co.uk`.
- Sensitive-pattern scan across both emitted build trees: zero common service-role, private-key, Resend, or Fixaroo credential signatures. This scans common patterns and cannot prove arbitrary credentials are absent.

## Bundle-size investigation

The verified baseline artifacts at the R01 base commit have entry bundles of 1,291,255 bytes / 350,002 gzip (service) and 1,291,259 bytes / 350,002 gzip (marketplace). The prior R01 measurement was 501,867 bytes / 145,418 gzip. The production-configured public and staff entry bundles are 501,953 bytes / 145,467 gzip. This is 789,302 bytes (61.1%) smaller than the baseline service entry and 204,535 gzip bytes (58.4%) smaller. The production configuration adds 86 bytes compared with the prior R01 measurement. The Vite 500 KB warning remains and is accepted for this release; no further optimization was performed.

## Artifact routing, configuration and fingerprints

Build output locations:

- `C:\Users\Ayyaz\AppData\Local\Temp\stm-autotrader-r01\dist` — runtime-auto public artifact for `stmmotors.com` service and `stmmotors.co.uk` marketplace roots.
- `C:\Users\Ayyaz\AppData\Local\Temp\stm-autotrader-r01\dist\staff` — staff-mode output for the `staff.stmmotors.com` document root. The normal build also includes it below the public `dist/staff/` route.

Both HTML files reference `/assets/index-DVRha7qk.js` and `/assets/index-DAVUEbNl.css`; all references resolve within their respective deployment roots. `dist/.htaccess` serves existing files, delegates `/staff/` to the nested staff root, and falls back to the public app shell. `dist/staff/.htaccess` keeps missing file-like paths as 404s and sends extensionless routes to the staff app shell. Both rewrite-rule checks passed.

Production-configured SHA-256 fingerprints:

- `dist/index.html`: `26C09A9B1C42DC05B0CBF8C8125847548119E2523395D979E5A9EADCA9D8050F`
- `dist/.htaccess`: `C35D43FA3308E73380496FE779C61A5AF808078B5B0414F850596ACF3EF0C35D`
- `dist/assets/index-DVRha7qk.js` (501,953 bytes; 145,467 gzip): `27D6C8CDE0E76DF4F84236FB9BA9345B8F856A893CCA0C862C70BFF1696148C2`
- `dist/assets/index-DAVUEbNl.css`: `4F98FB148A7E8C02FAC1ED83E820B423EE30DB2C0EB3B8DFF4D7A0BA91B5D216`
- `dist/staff/index.html`: `26C09A9B1C42DC05B0CBF8C8125847548119E2523395D979E5A9EADCA9D8050F`
- `dist/staff/.htaccess`: `A50865F361388354F6CDB99A0ADC36009C13D060AEAD4A371CAF866070E0C2C4`
- `dist/staff/assets/index-DVRha7qk.js` (501,953 bytes; 145,467 gzip): `27D6C8CDE0E76DF4F84236FB9BA9345B8F856A893CCA0C862C70BFF1696148C2`
- `dist/staff/assets/index-DAVUEbNl.css`: `4F98FB148A7E8C02FAC1ED83E820B423EE30DB2C0EB3B8DFF4D7A0BA91B5D216`

These hashes identify the build made from the existing R01 release commit with the public config source noted above. Rebuild and replace this fingerprint record if that source configuration changes.

## Live read-only backend checks

No business lookup or write request was sent. Using only the public anon key:

- Supabase Auth health GET: HTTP 200.
- `loqate-address-lookup` OPTIONS preflight: HTTP 204, POST allowed and requested CORS origin accepted for both `https://stmmotors.com` and `https://stmmotors.co.uk`.
- `hyper-processor` OPTIONS preflight: HTTP 204, POST allowed and origin accepted for `https://stmmotors.com` (the service flow using F04); HTTP 403 / origin rejected for `https://stmmotors.co.uk`. F04 is not used by the marketplace route. Preflight confirms gateway/CORS reachability only, not the function's live code or `manufactureDate` response.
- Supabase REST metadata root GET returned HTTP 401 with the configured public key, including when the key was supplied as a bearer token. This does not establish the app's specific table/RPC behavior, but leaves REST API compatibility unresolved and must be investigated before deployment.


## Remaining owner actions before deployment

1. **Resolve Supabase REST 401:** using authorized read-only project access, confirm the configured production URL and public anon/publishable key are a matching pair and verify the existing public client can make an expected harmless read-only REST request. If not, supply the approved matching public pair and regenerate both artifacts. Never use a service-role key.
2. **Confirm live function contracts:** the address lookup and vehicle lookup preflights passed on the service origin, but no business request was made. Confirm the deployed `loqate-address-lookup` request/response and `hyper-processor` DVSA payload (`manufactureDate`) through the owner's read-only backend evidence or an approved test path. Confirm the marketplace does not require `hyper-processor`; its current preflight from `.co.uk` is rejected by CORS.
3. **Hostinger baseline and backup:** current document roots and existing backups were not accessible. Before deployment, confirm the exact roots for `stmmotors.com`, `stmmotors.co.uk`, and `staff.stmmotors.com`; record current deployed build identity; create dated, restorable full-root backups including deployed HTML, `.htaccess`, metadata and referenced assets; save SHA-256 manifests and verify restore access.
4. **reCAPTCHA domains:** confirm the configured public site key permits the production hostnames required by the enabled forms.
5. **Post-deploy behavior:** after owner approval and upload, smoke-test `.com` booking/mechanic application, `.co.uk` marketplace home and route refresh, staff login and route refresh, mobile/desktop address lookup, independent quote forms, long address wrapping, and vehicle-year hydration. Record remote hashes and test outcomes separately from local checks.

The measured bundle size is accepted for R01; no further optimization is required for this release.


## Approval-gated GitHub push

The local candidate commit is prepared on `release/1.0.0-rc.1`. After owner approval and after the production build/configuration gates are addressed, push only this branch from this worktree:

```powershell
git push -u origin release/1.0.0-rc.1
```

Do not push to `main`, create a stable `1.0.0` tag, or publish a GitHub release for this RC. Follow the repository's annotated-tag policy for a later approved stable release.

## Approval-gated Hostinger deployment

1. Confirm the approved production-configured build hashes, backend checks, all three document roots, and verified dated backups before upload. No production operation has been performed for R01.
2. For `stmmotors.com` and `stmmotors.co.uk`, package the contents of `dist/` (including `.htaccess`) into their respective roots. They use the same runtime-auto public artifact; verify `.com` selects service and `.co.uk` selects marketplace.
3. For `staff.stmmotors.com`, package the contents of `dist/staff/` into the staff root so its `index.html`, `assets/`, and `.htaccess` are at that root.
4. Upload the new fingerprinted assets first. Keep previous assets. Replace each target's `index.html`, `.htaccess`, and associated static metadata only after asset upload completes.
5. Smoke-check `.com` booking and mechanic application, `.co.uk` marketplace home and route refresh, staff login and route refresh, address lookup on mobile and desktop, independent homepage quote forms, long selected addresses, and booking-year hydration. Record results and remote hashes for all three roots.

## Rollback

If any smoke check fails, restore each target from its own verified pre-deployment archive, including the prior `index.html`, `.htaccess`, static metadata, and referenced assets. Verify remote hashes against the pre-deployment SHA-256 manifest, then smoke-check each restored site and its route refresh. Keep candidate assets until the restored HTML is verified; remove candidate-only assets only after rollback succeeds. R01 requires no database, function, or other backend rollback because it makes no backend deployment change.

No GitHub push, tag, upload, or production deployment has been performed.