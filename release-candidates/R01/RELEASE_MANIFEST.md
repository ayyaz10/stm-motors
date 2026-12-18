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

R01 adds no schema, RPC or Edge Function change. F03 reuses the existing `loqate-address-lookup` contract and F04 consumes the existing DVSA `manufactureDate` field. These dependencies are present in the source baseline.

A live read-only check of Supabase function deployment/state and current Hostinger deployment identity was not possible here: no authorized production Supabase access or approved production build configuration is available, and the public website origins were inaccessible to the available read-only browser. Production compatibility therefore remains **unverified**. Before approval to deploy, the owner must confirm the deployed `loqate-address-lookup` endpoint is available with the existing request/response contract, confirm the DVSA response field, and record the currently deployed frontend commit/build identity. No production behavior is claimed by local tests.

## Tests and build evidence

- Focused regressions: 4 suites, 37 tests passed (homepage, mechanic application, vehicle postcode selection, car details form).
- Full regression suite: 35 suites, 279 tests passed in the preceding R01 preparation run.
- `npm run lint`: passed.
- `npm run build`: passed TypeScript, public build, staff build, and required staff output validation.
- Build used no production `.env`; public values were absent from the process environment. `.env.example` contains placeholders only.
- These are validation outputs, **not deployable production artifacts**. The owner must make the approved public values available to a clean build using `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public anon/publishable key only), `VITE_RECAPTCHA_SITE_KEY`, and `VITE_SITE_MODE=auto`. The source of truth currently available in this worktree is only `.env.example` and deployment documentation; neither contains approved production values. Owner action: inject the approved values into the authorized CI/build environment or provide them through the approved secure local build mechanism, then regenerate and re-audit all artifacts. Never put `SUPABASE_SERVICE_ROLE_KEY`, provider credentials, or other private values in frontend variables or build output.

The public `dist/` artifact uses runtime host resolution: `stmmotors.com` selects the service journey and `stmmotors.co.uk` selects the marketplace journey. Both domains deploy the same `dist/` output. Staff uses the separate `dist/staff/` build produced with Vite mode `staff` for `staff.stmmotors.com`.

## Bundle-size investigation

The checked-in baseline artifacts at the verified `main` commit provide the comparable pre-split result:

| Artifact | Entry JavaScript | Gzip |
| --- | ---: | ---: |
| Baseline service | 1,291,255 bytes | 350,002 bytes |
| Baseline marketplace | 1,291,259 bytes | 350,002 bytes |
| R01 public entry | 501,867 bytes | 145,418 bytes |

R01 reduces the public entry by 789,388 bytes (61.1%) versus baseline service, and by 204,584 gzip bytes (58.5%). The remaining 501.87 KB entry is still above Vite's 500 KiB warning threshold; this explains the warning without indicating that route splitting failed. The build emits route-specific lazy chunks. No excluded feature code was imported to reduce or explain this size.

## Artifact routing, configuration and fingerprints

Public `dist/index.html` references `/assets/index-B7JGgr7o.js` and `/assets/index-DAVUEbNl.css`. It is configured for runtime `auto` site selection and includes both production host mappings. Staff `dist/staff/index.html` references `/assets/index-DvEB_ssM.js` and `/assets/index-DAVUEbNl.css`, with the staff build mode and separate output root validated by `prepare-staff-output.mjs --require-main`.

`dist/.htaccess` serves real files, delegates `/staff/` routes to the staff root, and falls back to the public `index.html`. `dist/staff/.htaccess` serves real files, leaves missing file-like paths as 404s, and sends extensionless app routes to its own `index.html`.

SHA-256 fingerprints for the validation build (all must be regenerated after production configuration is supplied):

- `dist/index.html`: `A58FC74F344D85B2A8D55842842B28F2F6A8E783C65B3F28B2FBA17E1964A345`
- `dist/.htaccess`: `C35D43FA3308E73380496FE779C61A5AF808078B5B0414F850596ACF3EF0C35D`
- `dist/assets/index-B7JGgr7o.js`: `0A4BF36A1E8D02499D0295DDCC468697E79C2847A5546957B39B80026D095376`
- `dist/assets/index-DAVUEbNl.css`: `4F98FB148A7E8C02FAC1ED83E820B423EE30DB2C0EB3B8DFF4D7A0BA91B5D216`
- `dist/staff/index.html`: `57B0D1E604E36BDF7584E5A46629C010D5444AD32520A4000B2B94C2A4A3E4E1`
- `dist/staff/.htaccess`: `A50865F361388354F6CDB99A0ADC36009C13D060AEAD4A371CAF866070E0C2C4`
- `dist/staff/assets/index-DvEB_ssM.js`: `51D6AD2BC6B837B5F2C424AF2FBFF8D20CC80A5AB38E8CCBDAD8E634C5586EB2`
- `dist/staff/assets/index-DAVUEbNl.css`: `4F98FB148A7E8C02FAC1ED83E820B423EE30DB2C0EB3B8DFF4D7A0BA91B5D216`

A sensitive-pattern scan of emitted artifacts found no common service-role, provider-key, private-key, or cloud-key signatures. The configured Supabase URL was absent, as expected for this validation build. Pattern scans cannot establish that arbitrary credentials are absent; rerun the audit on production-configured output and confirm only public client values are present.

## Release blockers and owner actions

1. **Production build configuration:** provide the four public build settings above via the approved build environment; regenerate the public and staff outputs and record fresh fingerprints. Do not provide or compile private credentials.
2. **Live backend compatibility:** use authorized read-only production access to verify the live `loqate-address-lookup` function and DVSA response field; record current frontend/backend identity. R01 itself includes no backend change.
3. **Hostinger baseline and backup:** current document roots and existing backups could not be inspected. Before deployment, owner verifies the exact roots for `stmmotors.com`, `stmmotors.co.uk`, and `staff.stmmotors.com`; records the currently deployed build identity; and creates dated, restorable archives of each full root including `index.html`, `.htaccess`, static metadata, and all assets referenced by the deployed HTML. Record SHA-256 manifests and verify archive restore access before starting an upload.
4. **Bundle warning:** retain the measured size evidence above and have the owner accept the 501.87 KB entry warning or request further optimization before production release.
5. **Post-deploy behavior:** after approval and upload, perform the smoke checks below and record results separately from build/test results.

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