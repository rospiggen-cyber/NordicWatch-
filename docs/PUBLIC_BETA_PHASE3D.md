# NordicWatch — Phase 3D Controlled Staging Deployment & End-to-End SAT
**Document:** NW-SAT-PB-002 | **Version:** 0.1 | **Date:** 2026-12-27  
**Baseline:** 290720503e864641eda6a668fe11529d88daffac (Phase 3C)  
**Decision:** OFFLINE DEPLOYMENT PREPARATION PASSED / PARTIAL LIVE D1 NEGATIVE TEST / PUBLIC RELEASE NO-GO. No Worker deployment, host exposure, or live authentication acceptance.

## 1. Executed evidence
| ID | Observed outcome | Disposition |
|---|---|---|
| D3D-01 | GitHub candidate identical to Phase 3C at start. | PASS |
| D3D-02 | Both dedicated D1 resources still present. Live beta ledger count=0; signup_open=0, cap=100, enrolled=0, accounts=0, grants=0. Live identity ledger count=0, auth flows=0, sessions=0. | PASS for inventory/closed state; **ledger blocker** |
| D3D-03 | Insert of a fictitious TEST beta user, reserved .invalid issuer/email and no credentials, directly into the isolated beta D1 while signup closed. D1 rejected with beta_enrollment_closed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER). Subsequent query: signup_open, enrolled, version, accounts, entitlements, lifecycle_events, admin_audit all 0. No user persisted. | PASS (one live database negative test; not hosted signup) |
| D3D-04 | Auth0 management dashboard displays login page. No authenticated tenant/operator or client verified; no secrets created or shared. | BLOCKED |
| D3D-05 | Offline staging configuration preparation tool: exact names, distinct D1 UUIDs, all feature flags off, no route/preview or collectors, pinned app build (42 assets), private output; 5/5 added local tests. | PASS (synthetic inputs only) |
| D3D-06 | Full local qualification rerun: 61/61 beta tests, 316/316 original regressions, 377/377 total, 21/21 static checks. First attempt 374/377 due to three browser startup failures (/usr/bin/chromium wrapper missing executable); reran using installed Chromium 158.0.8127.0 at /tmp/chromium, all passed. | PASS after documented test-environment correction |
| D3D-07 | New anonymous closed-gateway smoke utility checks 16 specified routes, exact status, no-store, no redirect, no cookie, expected generic 503 code. Tests used synthetic fetch responses; no actual staging origin approved/deployed. | LOCAL PASS / LIVE NOT RUN |
| D3D-08 | New staging Worker deployments, runtime bindings, Auth0 application/MFA, TLS/custom hostname, hosted test journey, real performance, provider rollback and monitoring. | BLOCKED / NOT RUN |

See [machine-readable rerun](PUBLIC_BETA_PHASE3D_EVIDENCE.json), [Phase 3C report](PUBLIC_BETA_PHASE3C.md), [staging runbook](PUBLIC_BETA_STAGING_RUNBOOK.md). No runtime changes, production changes, legacy Worker changes, automatic workflow or deployment performed. D1 negative test used only synthetic values and was rejected; no deletion, restore, user creation, signup change or audit mutation performed.

## 2. Migration deviation — stop condition
Dashboard-applied DDL in Phase 3C was not tracked by Wrangler. Actual live SQL checks confirmed **both databases lack the default d1_migrations table**. Do not execute migrations apply against these already-initialized schemas; do not insert fabricated ledger rows.
- Record exact restricted resource IDs, operator, change ticket and current/pre-migration recovery references. Independently compare actual schema definitions with repository SQL, and confirm empty state and no bindings/users.
- Review provider's documented migration/recovery procedures. Preferred path to a genuine ledger on newly created empty staging resources is an owner-approved controlled recovery to verified pre-migration state followed by ordinary Wrangler remote migrations in sequence, or new isolated migration-managed databases if recovery cannot safely produce a blank schema. Capture compatible backup before any restore; verify restoration, account isolation and no cross-environment references. Any replacement or restore needs explicit operator/owner review of scope and reversibility. Never touch production data.
- Verify post-migration ledger/version, schemas, triggers, initial settings and reference integrity. Repeat D3D-03. Record and approve in restricted change ticket. No live restore or ledger write done here.
- Cloudflare references: [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), [D1 CLI](https://developers.cloudflare.com/d1/cli-commands/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/). Operator verifies installed CLI behavior and account before execution.

## 3. Offline deployment preparation
Tools are deliberately not deploy scripts. They do not read secrets or call providers. After owner approvals and ledger reconciliation, run from the exact reviewed candidate checkout with locked beta dependencies and an installed supported Wrangler CLI for later operator review. Prepare a restrictive operator manifest **outside source control**, using values verified in the provider UIs (never put tokens or client secrets here). Example shape, not configuration:
```json
{
  "accountId": "<verified Cloudflare account ID>",
  "betaDatabaseId": "<verified isolated beta D1 UUID>",
  "identityDatabaseId": "<verified isolated identity D1 UUID>",
  "publicOrigin": "https://beta-staging.nordicwatch.eu",
  "oidcIssuer": "<verified dedicated Auth0 HTTPS issuer, trailing slash>",
  "oidcClientId": "<dedicated staging application client ID>",
  "changeTicket": "<restricted approved change reference>",
  "migrationReconciled": false,
  "resourceInventoryVerified": false
}
```
The hostname above is a **proposal**, not approved, reserved or live. The generator accepts only beta-staging.nordicwatch.eu or staging-beta.nordicwatch.eu HTTPS origins. The two attestation flags must reflect actual approved evidence; never set true to bypass a blocker. Syntax validation does not independently prove account, tenant, IDs or ownership. IDs are private operational metadata. Rejects unknown fields; output is not allowed inside the repository or reviewed source tree. No automated deploy or credential input.

```sh
node tools/prepare-public-beta-staging.mjs /private/operator.json /private/new-output-dir
```
Three generated Wrangler JSON configs: identity, private-app and gateway with exact new Worker names, workers_dev=false, preview_urls=false, disabled feature flags, no routes, cron, feeds or secret variables. Private app assets use worker-first handling with no HTML fallback. The output also includes a generated app artifact and preflight receipt. Private directory must be protected by the operator; do not upload generated configs or assets to GitHub or public Pages. Do not repurpose legacy staging Workers. Run supported Wrangler dry-run with explicit config in a restricted environment; inspect resolved account, bindings, bundles and route ownership. No actual Wrangler validation or bundling run performed here.

Owner/operator must confirm restricted deployment access scoped to the required staging work; no production credential reuse, no account-wide token issuance without separate review. Configure separate Auth0 app and owner MFA/recovery with approved redirect (staging origin + /auth/callback); manage OIDC_CLIENT_SECRET and BETA_PRIVATE_ORIGIN_KEY securely in provider secret storage, never chat/repo/logs. Names/format alone cannot prove resource isolation. Do not accept new terms, charges, public DNS/route or access grants without appropriate authorization. 
Deploy private identity and app disabled first, then gateway disabled, with all public and preview routes off. Verify deployed version, private bindings and absence of public origins. Only after separately approved controlled staging hostname/access boundary is established, expose closed gateway; no external registrations or beta publicity. Execute:
```sh
node tools/check-public-beta-staging-closed.mjs https://beta-staging.nordicwatch.eu --approved-staging-origin
```
This is an anonymous GET-only stage-A check, not authenticated SAT, direct-origin audit, DNS proof or penetration test. No redirect following, credentials or body retention. Stop on any failure. Do not run against production or legacy staging.

## 4. Live SAT execution gates
| Gate | Expected test evidence | Status |
|---|---|---|
| G0 | Owner decisions, ledger reconciliation, isolated provider/app, hostname, access and budget; signed change ticket | BLOCKED |
| G1 | Offline package, locked build, all flags off, operator Wrangler dry-run and exact deployed versions, route isolation | LOCAL ONLY |
| G2 | Anonymous closed gateway probes, no direct private assets/data/preview/alternate legacy leak | NOT RUN |
| G3 | SAT-01/02/03: verified synthetic registration, cap/failure, 336h expiry boundaries, owner MFA, audit, access/revoke/extend and pause | PARTIAL D1 negative only; all live SAT cases not run |
| G4 | SAT-04/05/10: controlled opt-in, exact metrics/consent withdrawal, feedback/survey, expiry/re-entry journey, owner dashboard | NOT RUN |
| G5 | SAT-06–09: actual recovery and post-restore revocation reconciliation, rights workflow, approved synthetic feeds, load, mobile, alarms | NOT RUN |
| G6 | Close signup/disable test routes, evidence disposition, owner signoff | NOT RUN |

Use only controlled synthetic test accounts, with a small approved cap and approved data purpose. Do not activate real telemetry or source feeds. Existing RTM and open Critical/High risks retain prior dispositions. No SAT-01–10 accepted in full. Production and public rollout require a new explicit decision.
