# Phase 3F — controlled closed Worker deployment & live SAT gate

Date: 2026-12-27. Change NW-PB-WORKERS-CLOSED-20261227. Public Beta release HOLD.

## Entry evidence
- D1 controlled migration run #2 passed. Post-cleanup validation run 52162080957 completed successfully. Both v2 databases migrated; both originals retained; migration credential revoked and environment secrets removed.
- Cloudflare dashboard inventory on 27 December: four D1 databases, original counters unchanged from migration closure; 16 existing Worker applications across two pages, none of the three exact prospective Worker names present. Dashboard reports Cloudflare Access requires Zero Trust setup; no existing staging access boundary inferred. No account/zone/DNS/Worker mutation for this check.

## Gate A: closed Worker deployment
The new workflow starts in validate-only mode on the exact development branch. It tests the orchestration and generates private temporary configurations from the pinned source. All three builds must pass Wrangler 4.177.0 dry-run with synthetic identifiers and no Cloudflare credentials. Node version/action commits and Wrangler direct version pinned; Wrangler transitive dependencies not fully lock-pinned. Beta app dependencies use npm ci. No assets/configs uploaded as public artifacts.

A future protected run requires a dedicated GitHub environment with exact branch, owner review, administrator bypass disabled, fresh short-lived token, separately verified actual manifest and explicit approval of the exact run. Required token scope must be confirmed in Cloudflare; account-level Workers Scripts Write may modify existing Workers and is broader than intended. Request D1 Read only for v2 metadata (no D1 Write, DNS or route permissions). Avoid account-wide access unless owner expressly approves. No Auth0 client secret or private-origin key needed for the closed gate. Verify actual Auth0 issuer/client identifier independently; synthetic identifiers only for dry runs.

Remote preflight verifies the four distinct IDs with explicit v2 name and EU metadata; historical migration evidence remains authoritative for schema. It refuses to overwrite a named existing Worker, executes private identity then private assets then gateway, and verifies all existing names remain in the final inventory. No migration, deletion, restore, scheduled collection, public route, workers.dev, preview URL, feature flag or real registration. A failed/interrupted partial deployment is HOLD; do not retry automatically or delete Workers. The runner has no provider-level per-Worker permissions and inventory check cannot prove existing revisions stayed unchanged; inspect provider deployment records and resolved settings separately. The production environment is out of scope.

## Gate B: closed hostname & anonymous acceptance
After independent checks of Worker versions, private assets worker-first, service bindings, v2 IDs, no public previews or alternate origins, verify the approved exact beta-staging.nordicwatch.eu hostname is available and a restricted staging access boundary is configured. Separately approve creation of only the staging hostname. Run 16 anonymous closed checks from the staging origin when access boundary permits; if protected by Cloudflare Access, distinguish Access denial from gateway behavior. No public signups. Do not bind legacy Workers or enable feeds.

## Gate C: live SAT
Verify the actual dedicated Auth0 app, callback/logout URLs, test mail, secrets, owner MFA/subject provisioning, private app asset allowlist and synthetic-only source adapters. Enable only under a separately reviewed, controlled synthetic test change. Run SAT-01–10 from staging runbook with actual test evidence. Close registration and revert unnecessary flags after test. Privacy/source terms, rights requests, recovery, load, mobile devices and operational alarms remain outstanding. No public beta launch or production deployment without new explicit approval.

## Local qualification
83/83 beta/control tests, 316/316 original regressions, 399/399 total; 21/21 targeted static checks on retained source snapshots. Initial run yielded 3 browser startup failures using environment's default Chromium path; corrected to the known installed `/tmp/chromium` binary and reran all tests successfully. Source snapshots are not independently compared file-by-file to remote. CI dry run and actual deployment remain separate gates.
