# NordicWatch — Phase 3B Public Beta Readiness & Release Qualification
**Document:** NW-RQ-PB-001 | **Version:** 0.1 | **Date:** 2026-12-27  
**Reference:** NW-URS-PB-001 v0.1; Phase 3 baseline 54ee5104bad1fdf46451013dd9add4e7d6eb36a2; original product source baseline 9aeceae48301b6395ad061f817b3640753db849a.  
**Decision: LOCAL QUALIFICATION PASSED / PUBLIC RELEASE NO-GO.** No owner release authorization recorded. No production/staging deployment performed.

## Scope of qualification
Local development candidate only. This phase adds qualification tests, repeatable evidence runner, RTM, staging/rollback runbook, privacy/source and owner decisions, and this report. Does not change runtime code, production workflows, secrets, live resources, signup settings or collectors. All committed staging examples remain off; original product code is unchanged. No claim that current production legacy access is private.

No actual staging configuration files were present; no configured Cloudflare/Auth0 CLI credential environment or relevant direct tool was available in this workspace. The separate staging hostname, isolated resource IDs and provider operator access must be supplied/approved. No attempt to provision or deploy via the existing production GitHub workflows. Deployment workflows inspected in the source snapshot target main on push; manual dispatch can target production, so none were invoked. No live security, licence, privacy or staging qualification marked pass.

## Evidence
See [machine-readable local run](PUBLIC_BETA_PHASE3B_EVIDENCE.json), [RTM (TSV)](PUBLIC_BETA_RTM_v0.1.tsv), [staging/recovery runbook](PUBLIC_BETA_STAGING_RUNBOOK.md), [owner review](PUBLIC_BETA_OWNER_REVIEW.md).

| Suite / check | Actual local result |
|---|---:|
| Original product regression | 316/316 |
| Previous beta tests (including Chromium) | 50/50 |
| Added Phase 3B qualification tests | 6/6 |
| Total automated local test cases | 372/372 |
| RTM unique IDs vs supplied URS | 68/68; IDs and priorities compared programmatically |
| Reviewed staging example flags and template checks | Passed; actual configuration not tested |
| Live staging / real services / physical mobile | NOT RUN |

Local run Node 24.24.0, installed locked oauth4webapi/Playwright dependencies, real headless Chromium for existing synthetic user/owner/map tests. Original regressions from pinned snapshot, not an actual deployed site. The evidence JSON records UTC timestamp, test counts, local load statistics and static checks. It is not a signed build or validation certificate. No real accounts or provider data in fixtures. Local desktop + mobile viewport test is not physical Android/iOS or cross-browser acceptance. No independent penetration test or exhaustive secret scanner; targeted example-config checks only.

### New Q-series
| Case | Local evidence / observed result | Live residual |
|---|---|---|
| Q-01 | Anonymous/expired/non-MFA account denied product; active account allowed only approved routes; owner-only APIs, cache-control, unknown routes, cross-origin rejection and gateway-off denial | Actual alternate origins/Pages/CDN/asset/public routes |
| Q-02 | Populated v1 SQLite → v3 schema; preserves entitlement/lifecycle/audit; integrity and FK checks; uniqueness and audit immutability | D1 actual migration/version/concurrency |
| Q-03 | Local SQLite file backup/restore. Restored snapshot reintroduced active older grant; gateway closed, later revocation reconciled, access denied after controlled local re-open | Actual D1 recovery, all later revocations/withdrawals/deletions and provider sessions, RPO/RTO |
| Q-04 | Synthetic separate identity DB denies valid cookie issued to other DB | Real Cloudflare/Auth0 resource segregation |
| Q-05 | Inject identity and application DB outage; deny data, no upstream call or internal error disclosure; feed failure safe | Real provider/DB/feed faults and alerts |
| Q-06 | Synthetic 100 beta accounts, 600 gateway requests @20 concurrent, plus 600 baseline in-process mock feed requests. No error. Mixed GET account/feed/tile; not a production workload | Representative live staging baseline, worker/D1/per-tile cost/latency/quotas |

Final consolidated Q-06 run: mock feed baseline p95 11.380 ms; gateway p50 4.861 ms, p95 36.579 ms, p99 73.968 ms; 0/600 errors. Local measurements vary with execution concurrency and CPU scheduling; synthetic baseline is not comparable to actual current NordicWatch p95. **URS NFR-011 live guardrail not qualified.** Retest in staging with agreed concurrency, route distribution, real private feeds, geographic latency, and cost/quotas.

### Repeat evidence
From repository root, Node 24 and locked beta deps; installed Chromium executable path:
```sh
npm ci --ignore-scripts --no-audit --no-fund --prefix cloudflare/public-beta
NW_CHROMIUM_PATH=/path/to/chromium NW_QUALIFICATION_OUTPUT=/path/to/new-evidence-directory node tools/qualify-public-beta.mjs
```
For partial checkout set NW_BETA_SOURCE_ROOT to the exact reviewed original source. Runner only local, writes optional new evidence dir (no overwrite); report always NO_GO until separate owner-reviewed live qualification. `--require-release` deliberately fails closed with current unevidenced release gates; not a deploy script. No generated map, node_modules or configured secret files committed.

## RTM disposition
All 68 actual URS IDs linked to code, local scenario and remaining evidence. A = public-beta-access, I = identity, P = product, N = analytics, F = feedback, Q = qualification, R = original regression. Each beta test file is under tests/public-beta-<group>.test.mjs. LOCAL_PASS means scoped implementation demonstrated by local scenario only—not full URS acceptance. PARTIAL and NOT_IMPLEMENTED identify implementation or evidence gaps. Every P0 still needs staging or approved disposition (without accepting unresolved Critical/High security/privacy risks).
| Priority | LOCAL_PASS | PARTIAL | NOT_IMPLEMENTED | Total |
|---|---:|---:|---:|---:|
| P0 | 33 | 24 | 2 | 59 |
| P1 | 2 | 3 | 4 | 9 |
| Total | 35 | 27 | 6 | 68 |

P0 not implemented: NW-NFR-001 approved notice/terms and versioning, NW-NFR-004 full data rights workflow. Additional P0 partial includes broader retention/jobs, real provider/email recovery, origin isolation, monitoring and source permissions. P1 not implemented: trial reminder, anonymous landing visits, acquisition attribution, cost summary. Do not equate 372 green local tests with 372 independent requirements or validated operational system.

## Release risk register
| ID | Severity | Risk / observation | Exit evidence |
|---|---|---|---|
| RQ-01 | Critical release blocker | Existing legacy public Pages/Worker routes are independent of new beta gateway. Intended private resources could be accessible if not migrated. Not a newly tested live exploit. | Actual route inventory, owner classification, close intended private paths and staging direct-origin, CDN and legacy SW tests. |
| RQ-02 | High | Actual Auth0/D1 identity, MFA/recovery, abuse and environment isolation not verified; no dedicated staging credentials/config. | SAT-01–03/06/09 with real isolated resources, least privilege and provider approval. |
| RQ-03 | High | Privacy notice/terms, data rights, lawful-purpose/retention and backup/deletion processes unapproved or unimplemented. | Approved controller/contact/purposes/terms and version, data lifecycle implementation/test and provider arrangements. |
| RQ-04 | High | No private actual ADS-B/tile adapter and no approved complete source inventory/licence register; legacy independent sources. | Approve exact source scope, adapters, provider terms, quota/attribution, direct origin and source health tests. |
| RQ-05 | High | Restore may resurrect revoked grants, withdrawn analytics or erased accounts; only local recovery rehearsed. | Actual D1/provider drill, reconciliation and session revocation, signed RPO/RTO; keep gateway closed until reconciled. |
| RQ-06 | High | No end-to-end live rate limit, alerting, OTP delivery and operator escalation, live performance or quota proof. | Configured/tested staging monitoring and approved limits plus representative load. |
| RQ-07 | Medium | Optional telemetry not a full population measure; missing D0 activation/full feature taxonomy/historical coverage and active time. | Coverage/definitions owner acceptance and complete required measurement controls. |
| RQ-08 | Medium | Physical-device/accessibility and real browser/PWA migration not verified. | Android/iOS and desktop matrix, keyboard/contrast/touch and actual cache tests. |
| RQ-09 | Medium | Trial reminder, anonymous landing requests, attribution and cost summary remain P1 gaps. | Prioritize or owner defer before release. |

## Release gate decisions (all open)
1. Staging provisioned and live acceptance: BLOCKED, no resource access/configuration.
2. Security and actual origin protection: OPEN, RQ-01/02.
3. Privacy, retention and rights: OPEN, RQ-03.
4. Source permissions, allowlist and real feeds: OPEN, RQ-04.
5. Actual load, monitoring and backup/rollback: OPEN, RQ-05/06.
6. Cross-device, coverage and owner accepted RTM: OPEN, RQ-07/08/09.
7. Explicit owner launch authorization: NOT GRANTED. Main and live site unchanged.

**Recommendation:** Owner-approved separate staging resources and provider configuration, then complete Phase 3B live SAT qualification and resolve P0 blockers; Phase 4 is a new controlled launch decision, not an automatic continuation. No public trial marketing until live production smoke test after separately approved deployment.
