# NordicWatch — Public Beta Phase 3: Feedback & Beta Evaluation
**Document:** NW-DEV-PB-003 | **Version:** 0.1 | **Date:** 2026-12-27  
**Baseline:** NW-URS-PB-001 v0.1, WP5 and outstanding measurement items; Phase 2 commit 36bc50a775c60b28fbd1aaeda346928a263478d8.  
**Status:** Development candidate only; release gates remain open.

## Implemented
- Visible Give feedback link on the protected map and verified account page, including expired trials. Feedback never restores map access. Active and expired, non-suspended/non-revoked beta accounts only; owner management remains MFA-protected. Feedback is independent of optional analytics.
- Plain HTML form: Bug report, Feature request, Data quality, General feedback; configurable 1–2,000 UTF-16 code unit maximum, optional explicit feature key, warning against sensitive/classified submissions. No screenshots, logs, coordinates, target selection, or automatic context. Account association supports authorized follow-up; no automatic outbound email.
- Same-origin POST plus account-context binding, bounded form parsing, schema validation, database constraints, per-account request ID deduplication and a rolling cap of ten accepted feedback items per day. No HTML interpretation of user text. Receipts and safe errors; no raw payload logged by application code.
- Account page offers one voluntary survey per wave: D7 (days 7–12 after original trial start), D14 (days 13–20, including expired accounts). No popup or repeated automatic email; link remains until submitted or dismissed, one terminal choice per account/wave/environment. Questions: usefulness 1–5, most-used coarse feature, willingness to continue, optional combined missing/return comments. No incentive or effect on access. Trial extension does not reset survey waves.
- Owner-only queue: feedback ID, authorized email, category, comment, optional feature, submitted time, NEW/REVIEWED/PLANNED/RESOLVED/CLOSED. Category/status/date/cohort/type/current trial state and text filters, paged list; versioned updates and trigger audit with status only, no raw message in audit. Survey response list has no contact identifiers; comments may nonetheless contain personal details.
- Beta summary includes feedback count, distinct contributors, new/triage/category counts; D7/D14 response/dismissal counts, mean usefulness and counts of Yes/Maybe/No. These are voluntary observed responses, not population-level rates or a willingness-to-pay prediction.
- Minimized themes CSV exports aggregate category, voluntary feature context, survey-wave and response counts only. No account IDs, emails, feedback IDs or free text. Small counts can be identifying in context: not guaranteed anonymous; review before sharing externally. Audit records export purpose/type.
- D1/D7/D13 observed cohort retention: first 24-hour day after activation is day 0; D1=[24h,48h), D7=[168h,192h), D13=[312h,336h). Registration/activation within selected period and cohort; only completed windows by selected period end and server clock. Mature denominator excludes modified entitlements and non-active accounts; measured denominator requires current policy consent effective by window start and verified measurement-start timestamp at/before window. Test/owner accounts excluded by default. Numerator is a qualified view in that window. Disabled/unverified telemetry, known failure since configured measurement start, or no measurement start => unavailable. No extrapolation; no claim that client-side drops or historical outages are fully observed. Zero denominator shows unavailable. Current scope and consent apply retrospectively. No active-time estimate, D0 activation KPI, or historical consent guarantee.
- Additive schema 0003_feedback.sql. Staging-only scheduled-handler cleanup for feedback and survey rows, configurable 30–365 days, disabled by default, no cron installed. Deletes records older than cutoff; minimum 30 days exceeds survey window and feedback retry window. Retains existing administrative audit metadata subject to separately approved audit retention. No production deletion or cleanup activation. Backup/provider data and broader account/analytics retention remain outstanding.

## URS traceability and disposition
| Requirement | Design / evidence | Disposition |
|---|---|---|
| NW-FB-001 | gateway.mjs, pages.mjs, beta-runtime.js; tests active/expired, protected map Chromium | Implemented locally |
| NW-FB-002 | feedback.mjs, 0003_feedback.sql, validation / browser receipt tests | Implemented locally |
| NW-FB-003 | optional allowlisted context, no automatic logs, account-switch test | Implemented locally |
| NW-FB-004 | evaluation.mjs, admin-ui.mjs, owner MFA/triage version/audit/queue tests | Implemented locally |
| NW-FB-005 | bounded form, dedupe, 10/day, XSS test, staging-only cleanup test | Partial: production policy, backup lifecycle and scheduled-job verification pending |
| NW-FB-006 | voluntary D7/D14 waves, dismiss, dedupe/window test, browser dismissal | Implemented locally; no email |
| NW-FB-007 | themes CSV aggregate-only, export audit and privacy test | Implemented locally; review small groups before sharing |
| NW-AN-012 / NW-ADMIN-009 | observed D1/D7/D13 matured subset and fixture counts | Partial: historical coverage, full feature taxonomy and deployed verification pending |
| NW-ADMIN-002 / NW-ADMIN-010 | feedback KPI, survey summary and retention | Partial: comparative periods and narrative themes not automated |
| NW-NFR-005 / NW-T-019 | feedback cleanup handler, staging cutoff test | Partial: wider retention, rights and backups unresolved |
| NW-T-017 / NW-T-018 / NW-T-024 | local SQLite and Chromium forms/queue/map, mobile viewport | Partial release verification; actual Android/iOS, live D1/provider and accessibility audit pending |

## Release/operational gate
BETA_FEEDBACK_ENABLED defaults to 0; BETA_FEEDBACK_MAX_LENGTH=2000 is a development proposal. BETA_FEEDBACK_PURGE_ENABLED=0, retention days blank and BETA_RETENTION_MEASUREMENT_START blank. Set a verified ISO UTC timestamp (e.g. YYYY-MM-DDTHH:mm:ss.sssZ) only after confirming continuous instrumentation and raw data coverage. Retention is disabled if a recorded failure occurred after that time. A staging/prod database must never be shared. No staging deployment or live account data in this change.

Browser testing revealed that the previous no-referrer policy causes browser form POST Origin to be null; scoped same-origin referrer policy is now used for HTML pages and protected UI assets. Cross-origin mutation checks remain unchanged. No external referrer transmission. Live provider and logout forms still need staging verification.

Phase 3 **feature candidate** is not public-beta readiness approval. URS Phase 3 also calls for approved privacy notice/terms and controller details, complete RTM, incident alerting, source licensing, performance/load, live identity/D1/private-source integration, backup/restore, deletion rights and cross-device verification. All remain explicit gates, together with Phase 1C/2 limitations. Owner must approve and stage before Phase 4; no automatic launch.

## Verification
From repository root, install locked beta dependencies, then run:
```sh
NW_CHROMIUM_PATH=/path/to/chromium node --test tests/public-beta-access.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-product.test.mjs tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs
```
For a partial checkout set NW_BETA_SOURCE_ROOT to the Phase 1C verified original source. Local SQLite/D1 adapter and synthetic identities, no live provider/service. Tests demonstrate local functionality only.

**Result:** 50/50 local tests passed (43 prior, including extended product browser coverage, + 7 Phase 3 tests).
