# NordicWatch development baseline · 15 December 2026

[Draft PR #51](https://github.com/rospiggen-cyber/NordicWatch-/pull/51) uses
`feature/adsb-staging-map-panel-20261211`. The remote head and clean local checkout both resolved to
`a3c79f1926ddb4e142445c694a90d7454d900bf7`. Review covered all eight files in the PR comparison with
`5aa12257a19800042f6237bd76d08db9af47ef0d` and the local changes described here.
This is a local regression baseline. All browser evidence below uses synthetic fixtures. No production probes, scheduled jobs, deployments or Cloudflare configuration changes were run.

## Regression record

| Check | Outcome |
| --- | --- |
| Original head, Node 24.22.3, CET | 334 passed, 1 failed, 0 skipped |
| Updated branch, Node 24.22.3, Europe/Stockholm | 345 passed, 0 failed, 0 skipped |
| Updated branch, Node 22.24.0, UTC | 345 passed, 0 failed, 0 skipped |
| JavaScript syntax | 128 files passed node --check |
| Chromium 156, Playwright 1.62.1 | Five Pixel 7 startup scenarios, desktop and Android news routing, desktop and Pixel 7 staging checks passed |

- The historical activation assertion in `tests/earth-observation-core.test.js` expected noon UTC and received 11:00 UTC. Offset-free ISO catalogue times now use UTC per the existing test contract. Explicit offsets have a separate regression case. Confirm the source convention against provider documentation before release.
- The original news runner failed to launch Edge. Chromium then exposed an expired fixture end date, a race with the first freshness calculation, and an outdated four-record expectation. The synthetic event spans the test run and four mocked responses each supply two records. Both inclusion and geographic exclusion assertions remain. Edge itself was not tested.
- A temporary hotspot regression during development was resolved by filtering legacy flight history at the shared array reader. The protected hotspot functions and existing assertions remain unchanged.

From the repository root with Node and Playwright installed, run the following. Substitute the local Chromium path as needed.

```sh
TZ=UTC node --test tests/*.test.js tests/*.test.mjs
TZ=Europe/Stockholm node --test tests/*.test.js tests/*.test.mjs
export CHROMIUM_PATH=/usr/bin/chromium
for script in tests/*.browser.cjs; do node "$script" || exit 1; done
git ls-files -co --exclude-standard '*.js' '*.mjs' '*.cjs' | xargs -n1 node --check
```

## UI and requirements traceability

The first ID is the existing requirement. Other rows are review checkpoints. See [panel criteria](ADSB_STAGING_MAP_PANEL.md) for the observation windows and limits.

| Requirement | Implementation and evidence | Remaining limits |
| --- | --- | --- |
| NW-URS-UX-001 | `scan-cards.js`, `index.html`, staging panel tests and `tests/staging.browser.cjs` check ten cards, no score on cards, detail drawer, explicit unassessed threat, unavailable versus verified zero and recovery | The experimental activity index is separate. Its reference contribution and mixed inputs cannot support a threat determination. Review legacy scores and evidence links before release. |
| Source context and test separation | Grouped layers, cached banner, semantic legend, observation popups, static infrastructure, report markers, analysis overlays and disabled trails reviewed in the PR. GPS demo defaults off. Staging ignores the legacy flight history array and rejects flagged test, mock, demo or synthetic cache records. | Layer headings and tags are shared markup. Verify default styling, keyboard access, small labels and contrast manually. Audit imported datasets and seed provenance independently. |
| Evidence before inference | `adsb-staging-panel.js` and `adsb-staging-geo.js` tests cover distinct snapshots, bounded history, reference sufficiency, stale rejection and repeated proximity. Browser checks exercise card failure and recovery. | Visibility and proximity do not establish intent. Verify the two histories stay consistent if only one panel accepts a sample. |
| Unknown coverage | `tests/infrastructure-watch-collector.test.mjs`, `tests/infra-watch-worker.test.mjs`, news reliability and staging tests cover storage errors, retained reports, unknown counts, malformed positions and cooldown | Test responses demonstrate handling only. The deployed ADS-B cache implementation is absent from this branch. |
| Secrets and rate limits | `tests/news-reliability.test.mjs`, `tests/news-source-health.test.js` and panel tests check sanitized errors, spacing and suppressed retries | Browser cooldowns are page-local. Verify cross-tab and Worker coordination, exposed Retry-After headers and provider-specific limits before live acceptance. |

## Source Health contract

- Infrastructure Watch records a failed provider attempt as UPSTREAM with a bounded reason. A deferred attempt is COOLDOWN with a retry time and does not count as a new request. Each feed honors Retry-After and a two-hour minimum on HTTP 429. The existing GDELT deadline remains readable. Successful empty results and failed checks remain distinct.
- A failed infrastructure snapshot read returns INTERNAL_STORAGE with no watch result. A failed write rejects the scheduled task with KV_WRITE_FAILED. A failed write cannot update its own health record or persist a new cooldown. Monitor task failures separately. The staging browser suppresses direct infrastructure fallback.
- Event /health and /news storage failures return non-cacheable HTTP 503 with INTERNAL_STORAGE. Source diagnostics omit configured URLs and arbitrary exception text. The news client keeps the six-second GDELT gap and defers further staging queries after throttling.
- Staging /mil interprets explicit KV and upstream codes, otherwise reports an unavailable cache. A 429 or explicit COOLDOWN pauses requests for at least 60 seconds. Longer visible Retry-After, retryAfterSeconds and cooldownUntil values take precedence. No alternate provider is tried. Verify actual response fields against a sanitized staging capture before relying on attribution.

## Capacity and security priorities

1. **Measure KV before enabling more collection.** See [KV accounting](../KV_LIST_AUDIT.md). Compare per-namespace reads, writes, lists, deletes, failed operations and scheduled completions over seven days with the estimates. Account telemetry, billing limits and deployed bindings were unavailable.
2. **Update deployment tooling in a separately tested change.** No project package manifest or lockfile exists. An isolated npm lock-only resolution with scripts disabled used Leaflet 1.9.4, Playwright 1.62.1 and the three deployment workflows' Wrangler 4.130.0 pin. npm audit marked five packages high and zero critical. Wrangler and Miniflare inherit findings from sharp 0.35.2, undici 7.29.0 and ws 8.21.0. Examples include GHSA-rgj7-g3m4-5g8c, GHSA-3wwx-pv8p-q78v and GHSA-37g9-w4hg-h9qr. A second resolution with Wrangler 4.173.1 reported zero findings. Validate compatibility, lock the toolchain and pin GitHub Actions by commit before adopting it. No workflow was deployed or upgraded. Vendored Leaflet JS and CSS matched npm byte for byte.
3. **Verify access boundaries.** A pattern scan of tracked files found no matching common token or private-key signatures. This does not cover history, deployed secrets or every credential format. Local env files, keys and Wrangler config are ignored. Review token scope and rotation, restrict diagnostics that expose operational metadata, and keep raw exceptions out of stored collector summaries. An Origin check alone cannot authenticate callers.
4. **Close test gaps.** Add browser jobs to CI and cover concurrent tab throttling, storage failure during cooldown persistence and end-to-end stale recovery with nonempty synthetic positions. Production health, sync and live provider scripts are outside this baseline.
