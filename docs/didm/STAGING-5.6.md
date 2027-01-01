# Staging 5.6 · NW-URS-DIDM-001

This addendum supersedes the offline-only scope of README and RTM for the reviewed build. Production remains blocked. Only the dedicated staging branch deploys this module. NW_DIDM=reviewed includes the panel and the worker variable DIDM=reviewed gates the cache job and authenticated routes. The separate fixture build is for local regression only.

## Provenance and boundaries

Initial cache check 2026-12-19, exact UTC milliseconds in didm/initial.mjs. Only source metadata is bundled. GET the existing NordicWatch staging evidence cache once per scheduled run at minute 12 UTC, with retry floors and exponential backoff. No new publisher requests, keys or paid feeds. See staging-sources.js for existing access and licence terms. Source counts are cache occupancy across all sources, not incidents, completeness or publication rates. Counts are never added to incident metrics.

Swedish parliamentary questions and bills, Stortinget updates and EU Commission releases use controlled IDs. English, Swedish and Norwegian title matches for both sector and disruption enter owner review only. Descriptive Council URLs are excluded. Council and eight regional feeds are coverage context only. Press results in the upstream cache have topic tags but no titles. Gaps, selection bias and updates limit comparisons. No automatic attribution, no claimed comprehensive European coverage. Initial review queue was empty.

Historical context only, transcribed from CSIS, Inside Russia’s Sabotage Campaign, published 17 December 2026, figure 4.5 note. The authors identify 13 cases directed at defence industry within their selected study sample including plots between 24 February 2022 and 15 November 2026. No incident import or polling of CSIS, no reproduction of full text. https://www.csis.org/analysis/inside-russias-sabotage-campaign . Other research candidates remain disabled. No historical baseline validated.

## Operation

Reports → Defence Industrial Disruption or What Changed? → Defence Industrial Disruption. GET /beta/disruption-summary requires an active session. Returns statusData, checked and good timestamps, source health, previous successful source counts, and approved aggregates only. Missing observations use null. Source health and fixed study context are explicitly separate from region and period filters.

Owner only → /beta/account → Review industrial disruptions. Inspect the original reference outside the module. Check eligibility, occurrence date, country, origin and duplicates. Do not equate parliamentary questions with confirmation. Reject irrelevant leads via retraction. Merge same-country duplicate references only after verification, split and re-review errors. Corrections require the current revision. Attribution publication is disabled. POST /beta/disruptions is same-origin and owner-only. Audit shows the last 30 entries. Never enter private or operational details.

Dedicated Durable Object instance didm-staging-v1, separate from portal and APK storage. New keys didm-v1 (bounded working state with last two snapshots), run:<ms>, snapshot:<ms>, audit:<revision>:<sequence>. Transactions preserve earlier state on write failure. No existing records migrated. If capacity limit reached, suspend collection and review retention. Preserve prior commit b7a668f and take a protected storage backup before any destructive change. Rollback by reverting staging to the previous bundle and removing the schedule. Keep the new storage isolated. No production migration.

## Updated verification

518 Node tests passed. tests/didm-service.test.mjs adds T-02, T-05 and T-08 for cache-only ingestion, retry, durable state simulation, revision conflicts, hostile inputs and suppression. tests/beta-runtime.cjs exercises T-01/05 with disposable workerd sessions, owner and tester permissions. T-09 local Chromium 390 and 1440 widths, locally mocked endpoint with the real seed. Staging-beta, visual, AIS and Geographic Insights suites passed. Wrangler dry run succeeded. No remote authenticated performance measurement.

DIDM-003/005/007/008/009/015 and NFR-001/002/003/005 now have a staging path in didm/cache.mjs, didm/service.mjs and cloudflare/beta-staging.mjs. Outstanding production gates include broader approved source access, reviewed claim wording and conflicting claims, end-to-end live evidence and coverage validation, release-to-release privacy review, deletion and retention, statistical model qualification, remote performance and owner acceptance. No inferred claims or numeric anomaly alerts. P1/P2 deferred.
