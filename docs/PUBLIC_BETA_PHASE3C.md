# NordicWatch — Phase 3C Live Staging Qualification
**Document:** NW-SAT-PB-001 | **Version:** 0.1 | **Date:** 2026-12-27  
**Candidate:** 6a8b7d3197d22d59adc2186ed0da420fd5bfd2f6 (Phase 3B)  
**Branch:** codex/public-beta-phase1-access  
**Decision:** PARTIAL LIVE INFRASTRUCTURE QUALIFICATION / NO_GO. Owner review pending.

## 1. Scope and observed evidence
Connected to the existing Cloudflare account's live console. Inspected existing staging Worker inventory; existing staging resources are distinct from the proposed public beta stack and were not repurposed. No production Worker, DNS, binding, route, deployment, collector, secret or signup setting was changed. No public trial was opened. Two new isolated D1 resources were created, with EU jurisdiction selected for both; no production data copied. No pricing plan change or purchase action performed. Runtime and deployment code unchanged. Cloudflare usage is metered; no ongoing cost guarantee.

| Evidence | Actual observation | Result |
|---|---|---|
| C3-01 Candidate baseline | GitHub comparison returned identical to Phase 3B; local qualification evidence from Phase 3B remains 372/372 tests and 21 checks (not a rerun or live acceptance). | PASS (baseline only) |
| C3-02 Dedicated D1 inventory | Created nordicwatch-beta-staging and nordicwatch-identity-staging; both visible in live D1 list. EU jurisdiction selected; no existing D1 resource was repurposed. | PASS (resource creation only) |
| C3-03 Recovery reference | Obtained pre-migration D1 Time Travel bookmark for each new database in its console. Restore not executed. Exact IDs/bookmarks are excluded from repository evidence. | PARTIAL |
| C3-04 Identity schema | Executed identity-migrations/0001_identity.sql in the identity D1 console; independently queried sqlite_master: auth_flows, identity_sessions and indexes auth_flow_expiry, identity_session_expiry present. | PASS (schema objects only) |
| C3-05 Beta access schema | Executed migrations/0001_access.sql in beta D1 console; console reported no data and no statement error. Verified expected access objects and settings after subsequent migrations. | PASS (schema objects only) |
| C3-06 Beta analytics schema | Executed migrations/0002_analytics.sql; console reported successful execution. Independently verified analytics tables, indexes and triggers. | PASS (schema objects only) |
| C3-07 Beta feedback schema | Executed migrations/0003_feedback.sql; console reported no data and no statement error. Independently verified feedback/survey tables, indexes and triggers. | PASS (schema objects only) |
| C3-08 Fail-closed seed state | Live query returned signup_open=0, signup_cap=100, enrolled=0, version=0; accounts, admin_audit, analytics_events, beta_feedback and beta_surveys each zero rows. No synthetic owner or external account created. Cap is default, not an approved live beta limit. | PASS (database seed state only) |
| C3-09 Referential integrity | PRAGMA foreign_key_check returned successful execution without violation rows in the new beta D1 console; empty user tables. | PASS (empty database only) |
| C3-10 Actual gateway/private app/provider integration | No dedicated new gateway, private assets, private identity Worker, provider application, private feed binding or synthetic test route deployed. Existing staging Worker is not evidence for these. | BLOCKED |
| C3-11 Actual rollback/security/performance | No live provider session, backup restore, concurrent enrollment, credential, direct-origin, physical-device, representative workload, monitoring or synthetic journey test executed. | NOT RUN |

### Live schema object record
Beta D1: **13 application tables, 5 named indexes, 12 triggers** (excludes SQLite/Cloudflare internal objects).
- Tables: account_denials, account_login_events, accounts, admin_audit, analytics_events, analytics_health, analytics_preferences, analytics_sessions, beta_feedback, beta_settings, beta_surveys, entitlements, lifecycle_events.
- Named indexes: analytics_subject_time, feedback_account_time, feedback_environment_time, login_account_time, surveys_environment_time.
- Triggers: analytics_session_update, analytics_withdraw, audit_no_delete, audit_no_update, beta_enrollment_limit, beta_initial_grant, entitlement_admin_guard, entitlement_audit, feedback_triage_audit, feedback_triage_guard, signup_admin_guard, signup_audit.
- Verified by live query: `SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type,name;`

Identity D1: **2 application tables, 2 named indexes**, verified using sqlite_master against the four expected names.

**Migration control deviation:** SQL was executed via the authenticated D1 dashboard console in the prescribed order, with SQL comments removed and whitespace normalized. This is not a recorded Wrangler migrations ledger. Applied schema objects and closed initial state were verified, not exact byte-for-byte schema definitions, data-preserving upgrades, trigger behavior under load, or ledger reconciliation. Before any further deployment or migration, a restricted operator must confirm actual database IDs and reconcile migration tracking with the already-applied DDL; do not blindly rerun non-idempotent 0001–0003 or mark versions applied without reconciliation. Record the pre-migration bookmark references and operator/time in the restricted change ticket; do not publish them. No rollback/restore performed or claimed.

## 2. Runbook and SAT disposition
See [NW-SOP-PB-001](PUBLIC_BETA_STAGING_RUNBOOK.md). S01 baseline reference verified; S02 partially complete (D1 inventory only); S03 partially complete (live DDL and seed checks; migration history, populated-state verification, primary-first sessions, concurrency and recovery outstanding). S04–S10 blocked/not run. SAT-06 has partial isolated D1 infrastructure/recovery-reference evidence only; export, correction, deletion, restore/reconciliation, identity-provider isolation still not run. SAT-01–05 and SAT-07–10 not run; none of SAT-01–10 is accepted. No change to prior URS RTM acceptance or release-risk severity.

## 3. Next controlled operator action
1. Owner confirms approved dedicated staging hostname, separate Auth0 tenant/app and staging-only identity configuration (or explicitly approves revised identity design), test cap, restricted synthetic test population and budget. Do not copy production credentials or configure a public preview.
2. Operator records private database IDs and pre-migration bookmarks, reconciles migration ledger, verifies actual SQL definitions and environment/bindings, provides scoped approved deployment access via a secure operator workflow. Never paste secrets into chat or repo. Existing production deploy workflows must not be used. No new credential or broad permission granted in this phase.
3. Build and verify private app manifest and pinned artifact; configure private Worker bindings for identity, app and approved synthetic feeds, collectors off; set gateway and identity flags off and use only approved staging hostname. Verify route/preview/CDN/legacy inventory and independent direct-origin denial before test exposure. Do not repurpose legacy staging Workers.
4. Provision approved synthetic owner and test accounts; verify provider MFA/recovery, fail-closed routing, closed-signup denial, cap/concurrent trial grant, expiry, audited owner actions, optional consent and telemetry, feedback/surveys, privacy rights and monitoring.
5. Execute SAT-01–10 with evidence, reconcile post-restore revocations/withdrawal/deletions, test representative private feeds and physical devices; resolve P0 blockers and get owner sign-off. Keep signup closed afterwards. Public beta activation and production deploy require a separate release decision.

This report is browser-console observation evidence, not a signed deployment or qualification certificate. No source/licence, privacy, security, provider or latency acceptance is inferred from schema creation. Phase 3C remains open; NO_GO for public release.
