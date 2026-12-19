# NW-URS-DIDM-001 v0.1 · traceability and test record

Branch feature/didm-review-001. Evidence codes T-01 and T-09 refer to tests/didm.browser.cjs. T-02 through T-08 refer to named assertions in tests/didm.test.mjs. Paths below are relative to didm/ unless prefixed with ../. All passes apply only to the fixture build. Partial means an open P0 release gate.

| ID | Code | Evidence | Observed result and outstanding work |
|---|---|---|---|
| DIDM-001 | ../tools/build-staging.mjs, view.html | T-01 | Pass. Both entries open. Disabled build omits module. No job registered. |
| DIDM-002 | report.mjs, view.html | T-06/09 | Pass. Eight views reconcile. Europe 30 days has 15, Nordic/Baltic 7 days has 3 synthetic records. Confirm European boundary before live use. |
| DIDM-003 | sources.mjs | T-02 | Partial. Pending source makes zero calls. Real adapters and access review outstanding. |
| DIDM-004 | sources.mjs | T-08 | Pass on fixtures. Unexpected text and coordinates discarded before review. No external API or export. |
| DIDM-005 | review.mjs | T-03 | Partial. Replay, manual merge, split and shared wire origin tested. No automatic fuzzy matching or same-ID amendment processing. |
| DIDM-006 | review.mjs | T-04 | Pass. Confirmed occurrence with unknown attribution, assessment, court finding and withdrawal tested. |
| DIDM-007 | review.mjs | T-04 | Partial. Issuer and reference metadata only. Reviewed wording, conflicting claims and approved public links pending. |
| DIDM-008 | review.mjs | T-03/05 | Partial. Local role, queue and before/after audit work in memory. Server login integration, durable history and review UI pending. |
| DIDM-009 | report.mjs | T-05/06 | Partial. Failed writes ignored. Five change classes tested. References grouped per window. Per-change citations and combined revision history pending. |
| DIDM-010 | report.mjs | T-06/08 | Partial. Approved totals reconcile and no snapshot differs from empty. Per-month coverage calendar pending. |
| DIDM-011 | report.mjs | T-04/06 | Partial. Current statuses separate, withdrawn mapped to none. Multiple conflicting claims pending. |
| DIDM-012 | report.mjs | T-07 | Partial. No source-matched history. Numeric inference disabled. |
| DIDM-013 | report.mjs | T-07 | Partial. Synthetic spike produces reporting anomaly only. Production calibration pending. |
| DIDM-014 | view.html | T-09 | Partial. Static caveats and no threat claim. Context-specific explanations pending. |
| DIDM-015 | sources.mjs | T-02 | Partial. All six states exercised. No real health feed connected. |
| DIDM-016 | view.html | T-09 | Pass for fixed fixture. Reload restored region and window. No credentials in link. |
| DIDM-017 | planned export | T-10 | Deferred P1 print and CSV |
| DIDM-018 | planned digest | T-10 | Deferred P1 notifications |
| DIDM-019 | planned comparisons | T-10 | Deferred P1 paired views |
| DIDM-020 | planned safety benchmark | T-10 | Deferred P2 source compatibility |
| NFR-001 | sources.mjs, review.mjs, view.html | T-05/08 | Partial. Wrong capability denied, arbitrary URL rejected, textContent and escaped embedding. Live access controls and outbound review pending. |
| NFR-002 | sources.mjs | T-02 | Partial. Single flight and retry floor tested. Need rights, quotas, live timeouts and robots review. |
| NFR-003 | review.mjs, sources.mjs | T-02/05 | Partial. Retains successful snapshot in memory. Durable idempotency and stale publication pending. |
| NFR-004 | view.html | T-09 | Partial. Local timings only. Staging p95 unmeasured. |
| NFR-005 | review.mjs | T-05 | Partial. In-memory history only. Durable source failure and model audit pending. |
| NFR-006 | sources.mjs, review.mjs | T-05/08 | Partial. No personal data in fixtures. Retention and deletion controls pending. |
| NFR-007 | view.html | T-09 | Partial. Escape, text labels, desktop and mobile checked. Formal contrast and assistive technology review pending. |
| NFR-008 | ../tools/build-staging.mjs | T-01/09 | Partial. Local disabled build and regression tests pass. Deployment rollback drill and security sign-off pending. |
| NFR-009 | report.mjs | T-08 | Partial. One small intersection withholds all totals across all filters. Independent multi-release disclosure review pending. |
| NFR-010 | planned telemetry | T-10 | Deferred P1 metrics |

## Test report

Node 24.22.3, Linux. 515 passed, 0 failed, 0 skipped (506 existing and 9 new). First run exposed a single-snapshot bug, corrected and covered. Chromium, intercepted network, CSP from build, 390×900 and 1440×900. Local filter change through two animation frames p95 48.2 and 80.8 ms respectively (24 samples each, nearest rank, 22 active synthetic records in 365 days). These are not cold-load or staging latency results. Escape handling corrected after desktop test. Existing staging-beta, staging-ais and staging-geographic browser suites passed on desktop and mobile during development. T-10 not run.
