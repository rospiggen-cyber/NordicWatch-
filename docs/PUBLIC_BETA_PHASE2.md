# NordicWatch — Public Beta Phase 2
**Document:** NW-DEV-PB-002 | **Version:** 0.1 | **Date:** 2026-12-27  
**Baseline:** NW-URS-PB-001 v0.1, WP3–WP4; Phase 1C; owner dashboard mockup.  
**Status:** Development candidate; no deployment or production authorization.

## Implementation
- Owner-only `/admin` dashboard with server-side OWNER_ADMIN and signed MFA enforcement; separate HTML/CSS/JS and private no-store responses. English, dark NordicWatch UI, responsive table scrolling.
- Overview: verified registrations in selected period, verified accounts in selected cohort, current active/expired trials, successful login count and distinct accounts, independently measured product subjects, sessions, DAU/WAU, returning users, registration trend, aggregate feature views and unique subjects, current consent coverage, and ingestion health.
- Account table: email, verification/creation time, most recent captured successful login, trial timestamps, status, account classification, fixed sorting, email substring search, pagination. Trial extension, suspension, revocation and reinstatement use existing versioned, reason-required audited APIs. Registration cap and pause controls. Test classification is auditable.
- Separate account metrics and optional product analytics. Trusted private callback adds random login-event ID, stripped from public response. No auth/session tokens in analytics. Successful callbacks linked to an enrolled account only; refresh, polling, and account checks are not login events.
- Optional account preference, opt-in and withdrawal independent of trial access; withdrawal deletes product events and session state. Server checks current consent, entitlement and policy version at ingestion. Narrow payload accepts only random event ID and enumerated feature key. Server time, schema version and deployment environment; retry deduplication, 30 accepted events per subject per minute, sessions consolidated across tabs by 30-minute inactivity. No coordinates, targets, search terms, referrers, raw browsing trail, fingerprinting, or persistent browser analytics storage.
- Private map runtime records a foreground dashboard opening and explicit mapped feature-control activations, not every map refresh. Feature-control activations are a proxy for views; feature display success/route coverage still needs staging verification. No telemetry on a failed or disabled product endpoint is required for use.
- CSV aggregate and minimal account export, owner only, date range/type/state/coverage metadata, fixed field list, formula protection, 1000-account cap; audit entry before file response. No per-user clickstream.
- Additive migration `0002_analytics.sql`; existing schema unchanged. Account data and operational logs still reside in isolated beta DB; production and staging must use separate databases and service bindings.

## Measurement definitions and limitations
All date inputs UTC; end dates exclusive; period defaults to 14 calendar days, capped at 90 days. Cohort filters verified/activation dates. Current entitlement state is as of report generation, not historical state. External beta accounts only by default; owner and test inclusion explicit. Test accounts must be marked by the owner; automated check accounts must be classified test or use an isolated database. Account classification applies retrospectively to reports. Registration count is activated verified beta accounts in period, not registration attempts. Login count is successful new callback events from the instrumented adapter for known accounts, never API requests. Distinct signed-in accounts and observed product subjects are different populations.

DAU is the last selected UTC day; WAU is the last up-to-seven selected UTC days. Returning is at least two distinct UTC days in the selected window. Session count is distinct pseudonymous session IDs represented by accepted feature activity in the period, not active time. Feature share is unique measured subjects per feature divided by measured active subjects in period. Consent coverage is *current* opted-in accounts over scoped beta accounts, not historical coverage. Withdrawal removes historical optional observations; counts can decrease. No session duration is estimated. Missing/disabled/unverified metrics are shown as unavailable in cards. Partial observed nonzero counts marked; health is last successful insertion and last recorded failure, not independently monitored delivery completeness. Database-wide outages, rejected/rate-limited events, browser drops and periods before instrumentation are not fully observable. CSV carries observed data and health, not population estimates.

## URS disposition (development implementation; not release acceptance)
| Requirements | Disposition |
|---|---|
| NW-AN-001 | Partial: login + lifecycle/audit + debounced known-account denial; no approved retention schedule, unsuccessful-auth telemetry or proactive expiry event. |
| NW-AN-002/008/009 | Implemented and locally tested narrow schema/consent/withdrawal/server time, pending owner privacy and staging review. |
| NW-AN-003/004 | Partial: dedupe, foreground initial dashboard and mapped feature interaction, session inactivity logic; complete route/display verification, active time and full taxonomy coverage outstanding. |
| NW-AN-005/006 | Implemented basic deterministic counts, cohort/current state/type filters and test classification; historical consent denominator, automatic bot attribution, full cohort retention outstanding. |
| NW-AN-007 | Partial: separate nonblocking browser requests and callback waitUntil; ingestion error marker; no full end-to-end drop counter or deployed load test. |
| NW-AN-010/011/012 | Deferred: landing visits, acquisition attribution, mature cohort D1/D7/D13 and 24-hour activation KPI. |
| NW-ADMIN-001/003/004/005/006/007 | Implemented core local dashboard, security, filters, account list/actions, aggregate usage and audited export. |
| NW-ADMIN-002/008 | Partial: feedback unavailable until Phase 3; observed health is not proof of completeness. |
| NW-ADMIN-009/010 | Partial registration trend; product-day trend, mature retention and comparative beta summary outstanding. |

## Staging gate
All new flags default 0 in example: BETA_ADMIN_ENABLED, BETA_ACCOUNT_METRICS_ENABLED, BETA_PRODUCT_ANALYTICS_ENABLED. BETA_DATA_ENVIRONMENT explicitly staging; optional policy version empty. Keep collection disabled until purpose, notice wording, retention, deletion/backup handling and operational ownership approved. No automated retention purge implemented. Before release: implement and verify approved retention schedule and purge process, verify live D1 migrations/transaction semantics, provider MFA/callback, consent flows and complete feature taxonomy, isolated staging versus production, test account handling, health failure visibility and performance; resolve Phase 1C private source/legacy-origin dependencies. No real account data or telemetry activated. Do not merge/deploy this candidate without owner review and release gate.

## Local verification
Run from repository root after installing locked dependencies in cloudflare/public-beta:
```sh
NW_CHROMIUM_PATH=/path/to/chromium node --test tests/public-beta-access.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-product.test.mjs tests/public-beta-analytics.test.mjs
```
For a partial working copy set NW_BETA_SOURCE_ROOT to the Phase 1C verified original product source checkout. Tests use synthetic identities/SQLite and a local Chromium browser; no live provider, D1, source or production evidence. The test suite checks owner MFA authorization, callback event idempotence, consent/refusal/withdrawal, schema rejection, server time, session window, cross-account/test exclusion, UTC returns, rate limiting, simulated ingestion failure, audited classification/export, expiry denial, browser console filtering/management and prior private map functionality. 

**Result:** 43/43 local beta tests passed (35 prior + 8 Phase 2, including Chromium).
