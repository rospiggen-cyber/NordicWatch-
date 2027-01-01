# Defence Industrial Disruption · operator notes

Offline fixture review only. Never feed real reports to this build. No new dependencies, external requests by the module, credentials, database, migrations or paid services. Existing host application feeds are independent. Use intercepted browser tests to keep the whole page offline.

## Run and rollback

From repository root, use fresh output directories. Provide Playwright and a Chromium executable as for other staging browser tests.

```sh
node --test tests/*.test.js tests/*.test.mjs
node tools/build-staging.mjs ../default-build
NW_DIDM=fixture node tools/build-staging.mjs ../demo-build
CHROMIUM_PATH=/usr/bin/chromium node tests/didm.browser.cjs ../demo-build ../default-build
```

Open Reports → Defence Industrial Disruption · Demo, or What Changed? → Defence Industrial Disruption · Demo. Share links address only a versioned fixture, region index and days. The closed beta gate remains in force if staged. For rollback unset NW_DIDM and rebuild into a clean directory. Preserve the previous immutable bundle and commit before any future staging release. No durable module data exists to back up. Do not copy fixture output into production.

## Private API and data model

No public HTTP endpoints. sources.mjs collector(read) accepts an injected fake adapter returning status, rows and optional retry seconds. Epoch seconds for refresh and health. Only fixed fixture IDs accepted. Pending sources cannot run. Null means no successful batch. An empty array means a successful empty batch. Last successful refresh is process-local. Do not advance a snapshot on a failed or incomplete batch.

review.mjs desk(Symbol()) grants only the caller holding that same symbol access to the private session. This is a local test boundary. Never expose the capability to a browser. Use fixture.mjs and T-03/05 as executable examples.

1. submit controlled country, UTC date, sector, category, source ID, positive numeric fixture reference, publication and retrieval dates. Inspect queue. New references always await review. No geocoding, free text, site or person fields.
2. Check original lineage and evidence manually. Never merge by proximity, sector or date alone. merge survivor and duplicate, or split the absorbed ID, then review again. Source copies cannot establish corroboration.
3. review with explicit occurrence, investigation, classification, issuer and attribution. Record reason new, revised, corrected, reclassified or retracted. Inspect audit before snapshot. Retraction removes the record from active totals. Review of external wording and real adjudication are disabled.
4. snapshot accepts increasing epoch milliseconds and explicit success. compile compares the latest two successful snapshots using the same trailing complete UTC days. Output status, timestamps, suppression threshold, and eight aggregate views only. Distinct country, day, category, statuses and change intersections across both releases must each have at least three. Otherwise all views are withheld, including Europe, because differencing may disclose counts. This conservative policy can withhold useful data. No guarantee across arbitrary successive releases.
5. The builder embeds only synthetic aggregates. No record-level drill-down. Missing history returns NO_DATA. Incomplete real monthly coverage is unsupported. Never infer zero from absent feeds.

## Statistical boundary

experiment is an offline single-series test only. Twelve complete, matched and season-adjusted months, mean 5–100 and sample variance/mean 0.5–1.5 are provisional fixture checks. One-sided Poisson upper tail below 0.01 using a plug-in mean. No multiple comparisons allowed. No fitted uncertainty, prediction intervals, exposure model or validated seasonal controls. No result published. Overdispersion or missing history disables comparison. Validate baseline, denominators, backfill, revisions and multiple testing before enabling. Never conflate incident reports with sabotage or forecast risk.

## Release checklist

- [x] Isolated default-off demo, local regression and suppression tests.
- [ ] Owner approves source rights, geography, refresh budgets, reviewer role and retention.
- [ ] Integrate authorized durable review, adjudication, evidence, audit, retention and deletion. Back up prior state and test restore before additive migrations.
- [ ] Validate ingestion, coverage and baseline limitations against permitted sources. Keep inference disabled until validated.
- [ ] Complete open P0 items in RTM.md, privacy and security reviews, accessibility, staging performance and rollback drill.
- [ ] Owner accepts staging and separately authorizes production.
