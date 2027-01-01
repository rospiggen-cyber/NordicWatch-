# NordicWatch — RTM Gap Assessment: URS vs Qualification Evidence

**NW-RTM-GAP-PB-001 v0.1 — 2027-01-01 — Draft evidence review, not release approval.**

## 1. Scope and source control

- Requirements: NW-URS-PB-001 v0.1 (2026-12-27), [URS v0.1](https://chatgpt.com/library?file_id=libfile_fde3_f-2db20ab526208191a83fe6dc433d6208_1eda6abf111081919cf677bcbc271d81&account_id=personal), Library revision 0. Read all 431 lines including acceptance criteria, NW-T-001–026 and mandatory release gates. URS remains draft.
- Design/test baseline: [PUBLIC_BETA_RTM_v0.1.tsv](PUBLIC_BETA_RTM_v0.1.tsv), pinned development commit `4d24803f79251a49768fa9d4ee410c34f6015477`. Each row below inherits the design, original local test reference and residual gap from that file; this assessment adds qualification evidence and planned closure. Existing RTM and URS remain unchanged.
- Qualification evidence: [Phase 3F](PUBLIC_BETA_PHASE3F.md), particularly Gate A/B, C3 and RQ-01–05 entries; [staging runbook](PUBLIC_BETA_STAGING_RUNBOOK.md), SAT-01–10; [owner review](PUBLIC_BETA_OWNER_REVIEW.md), D01–D10 and documented approval dependencies. See [controlled migration evidence](PUBLIC_BETA_CONTROLLED_MIGRATION_EVIDENCE.md) and [MFA alternatives](PUBLIC_BETA_C3_MFA_ALTERNATIVES.md) for historical references.
- Method: match exact requirement ID and priority in both sources; assess acceptance criteria against documented results, with local test and live observation separated. No new execution of software tests or live checks in this documentation-only assessment. No new role grants, runtime, privacy approval or deployment. No credentials, personal identifiers, raw provider logs or tokens included.
- 68 unique numbered requirements matched 1:1, no missing/extra or conflicting priorities. The separate mandatory gate criteria and 26 test scenarios are also assessed below. Trace links to NW-T are assessment/planning links, not assertions that the full URS test has run.

## 2. Baseline disposition and current readiness

| Priority | RTM local pass | RTM partial | RTM not implemented | Total |
|---|---:|---:|---:|---:|
| P0 mandatory | 33 | 24 | 2 | 59 |
| P1 should | 2 | 3 | 4 | 9 |
| Total | 35 | 27 | 6 | 68 |

Baseline P0 local pass = 33/59 (55.9%); partial = 24/59 (40.7%); not implemented = 2/59 (3.4%). This is **historical local disposition**, not current release completion. Local coverage improved through RQ-02–05, but partial acceptance criteria and production/staging gaps cannot be promoted on those runs alone. P0 fully accepted at release level: **0/59 documented as fully accepted in this assessment** (not a claim that no subcriteria have passed). No full SAT-01–10 case accepted.

Current assessment statuses (mutually exclusive, not severity): **OBS** = meaningful directly observed staging/provider/configuration evidence, still incomplete; **HOLD** = outstanding live qualification depends on approved role/entitlement fixture, MFA or gated features; **OPEN** = other closure work remains, including no fresh RQ evidence. Where a HOLD row has observed evidence, retain it without treating the whole row as accepted. OBS 8, HOLD 23, OPEN 37 (P0: 8/23/28; P1: 0/0/9). Every P0 is open at release level; P1 remains non-blocking unless separately reclassified by owner.

### Evidence strength and most recent state

| Evidence | Documented result | Boundary |
|---|---|---|
| Gate A | Closed Worker deployment PASS; temporary credentials removed | Not production or SAT |
| Gate B | 16/16 anonymous Access redirects; owner reached closed landing | Edge only; no full header/status or origin inventory proof |
| RQ-01 | 7/7 owner-observed content results: registration unavailable, five route denial bodies, logout denial; verified synthetic non-owner success login; live D1 aggregate zero accounts/grants | HTTP statuses/cookies not independently captured; exchange visible but not independently transaction-linked; no active beta role |
| RQ-02 local | Two active TEST users; exact 52 admin route denials across feature flag states, own account isolation, synthetic feed positive | Synthetic SQL/IdP/bindings, no deployed active beta user |
| RQ-03 local | Trial exact boundary and retry, versioned extension, suspend/reinstate/revoke and immutable audit; no upstream on tested denial | Actual D1 concurrency, real existing sessions and in-flight behavior remain |
| RQ-04 local | Strict signed Owner proof, exact subject, valid bounded OTP timestamp, negative type/claim cases and synthetic RSA validation | Not provider scheduling or transaction-bound TOTP; no real provisioned owner |
| RQ-05 local | Session hashing, cookie flags, rotation, expiry, logout and replay; 80/80 Node + 1/1 Chromium final local run | Retained source, synthetic provider and DB; browser/provider live suite not run |
| RCA-05 | Positive live TOTP and two named Action executions on Jan 1; separate email-only transaction denied, protected account returns sign_in_required | Prompt intermittency reproduced; actual cancellation at TOTP prompt not qualified, no full correlated exchange evidence; one execution ID not proof of one Action |
| Staging baseline | Read-only observed signup closed, cap 100, zero accounts/owner/beta/grants/audit; gateway version f8e6893b Ready, product/admin and optional telemetry/feedback disabled | Snapshot, not new observation this turn; no public signup or real privileges |

The earlier 399/399 regression run is historical (83 beta/control + 316 existing); 81/81 is the final targeted RQ-05 run. Do not add these overlapping runs or claim new execution. RQ-01 functional scope PASS; RQ-02–05 local PASS within specified scopes. Full C3 live qualification HOLD; Auth0 support case 03159711 / RCA-05 OPEN. MFA timestamp age alone is not proof of a new challenge; a previously authenticated session may survive a failed new login, and logout affects the presented local session only. Confirm approved policy for step-up, session lifetime and global revocation.

## 3. Requirement-level overlay

Local status is copied from baseline; see the original RTM for the design and test evidence. The following closure criteria supplement rather than replace the URS acceptance criteria and baseline residual gap. Every row is linked to the exact URS ID and relevant planned NW-T scenario(s). Test IDs use shorthand (e.g. 001 = NW-T-001). All results remain unapproved for release.

| Requirement | Priority | Baseline local | NW-T | Current status | Qualification evidence delta | Remaining closure evidence |
|---|---|---|---|---|---|---|
| NW-AUTH-001 | P0 | LOCAL_PASS | 001 | OBS | Gate B landing and RQ-01 sign-in observed; registration closed. | Open registration CTA and public-access boundary only on approved release; no protected payload verification end-to-end. |
| NW-AUTH-002 | P0 | LOCAL_PASS | 002,026 | HOLD | RQ-01 verified provider identity, zero product accounts; no activation. | Approved eligible synthetic registration, unverified/duplicate negative cases and single activation. |
| NW-AUTH-003 | P0 | LOCAL_PASS | 002,003,009 | OBS | Dedicated staging Auth0 app, passwordless and positive MFA observed. | Architecture/processor approval and threat model; resolve RCA-05. |
| NW-AUTH-004 | P0 | LOCAL_PASS | 003,011 | OBS | Live email OTP success; RQ-05 local callback replay/expiry and session tests. | Actual provider OTP expiry/single-use, recovery, log/referrer redaction. |
| NW-AUTH-005 | P0 | PARTIAL | 002,003,025 | OPEN | RQ-05 local flow replay; not abuse qualification. | Provider/edge limits and enumeration/abuse tests. |
| NW-AUTH-006 | P0 | LOCAL_PASS | 003,011 | OBS | Logout CAPA observed; RQ-01 sign_in_required response body; RQ-05 local cookie/rotation/replay/expiry. | Actual HTTP status/headers/cookies, HTTPS, SSO/global policy, failed step-up with existing session, in-flight and browser/cache. |
| NW-AUTH-007 | P0 | PARTIAL | 003,009 | OPEN | Owner MFA recovery enrolment recorded; logout observed. | Verified ordinary-user recovery and owner approved recovery procedure including abuse/identity isolation. |
| NW-AUTH-008 | P0 | LOCAL_PASS | 009 | HOLD | Positive real TOTP and negative fail-closed observed; RQ-04 synthetic positive/negative; RCA-05 reproduced. | Repeatable fresh transaction-bound TOTP, recovery, restricted real owner bootstrap and privileged positive/negative SAT. |
| NW-AUTH-009 | P0 | PARTIAL | 006,007,019 | HOLD | RQ-03 local immediate lifecycle denial and reinstatement. | Actual suspension/revocation with existing session, separate end-to-end account deletion. |
| NW-AUTH-010 | P0 | PARTIAL | 020 | OBS | Gate A/B distinct staging resources and callback/host; temporary credentials removed. | Full prod/staging credential/user/redirect and telemetry negative isolation, key review. |
| NW-TRIAL-001 | P0 | LOCAL_PASS | 004,005,026 | HOLD | RQ-03 exact 336h and idempotent retry local. | Controlled live eligible account and single grant, actual D1. |
| NW-TRIAL-002 | P0 | LOCAL_PASS | 004,006 | HOLD | RQ-03 local exact millisecond boundary and denial. | Live server clock and all approved protected routes, fake client clock. |
| NW-TRIAL-003 | P0 | LOCAL_PASS | 005 | HOLD | Baseline local atomic activation; RQ-03 retry no reset. | Concurrent live D1 verification/activation and audit reconciliation. |
| NW-TRIAL-004 | P0 | PARTIAL | 004,024 | HOLD | RQ-03 local own status stays readable. | Live trial UX with localized timestamp/remaining access and representative devices. |
| NW-TRIAL-005 | P0 | LOCAL_PASS | 006,010,011 | HOLD | RQ-03 local 5 product/asset paths and 3 admin denials; RQ-01 unentitled only. | Live expired/revoked with valid existing session, direct origin/download and help/feedback. |
| NW-TRIAL-006 | P0 | LOCAL_PASS | 007 | HOLD | RQ-03 local versioned extend/suspend/reinstate/revoke and audit. | Approved owner and actual D1 lifecycle mutation, confirmation and audit. |
| NW-TRIAL-007 | P0 | LOCAL_PASS | 008 | HOLD | Live closed signup, cap100 and zero accounts observed. | Live cap concurrency/pause/resume with entitled users; controlled restoration. |
| NW-TRIAL-008 | P0 | PARTIAL | 010,023 | OPEN | Gate B closed paths; RQ-02 local synthetic route flag and feed. | Complete approved route/method/feature and source inventory, including old paths. |
| NW-TRIAL-009 | P0 | PARTIAL | 010,011 | OPEN | Gate B edge redirects; RQ-01 protected response bodies; RQ-03 synthetic no upstream. | Actual direct origins, legacy distribution, downloads/feeds/snapshots and caches; capture status and headers. |
| NW-TRIAL-010 | P0 | LOCAL_PASS | 009,010 | HOLD | RQ-02 local 52 admin denials and distinct context; RQ-04 synthetic privilege distinction. | Live active role, cross-account object/route tests, privileged owner and labs. |
| NW-TRIAL-011 | P0 | PARTIAL | 011,024 | OPEN | RQ-05 local session denial and Chromium logout; RQ-01 logout body. | Actual CDN/service worker/offline/BFCache and account switching, mobile/PWA/cutover. |
| NW-TRIAL-012 | P0 | PARTIAL | 012,020,021 | HOLD | Controlled staging schema migration/cleanup documented; zero product accounts. | Existing identity/collector mapping, conflicts, migration and restoration acceptance. |
| NW-TRIAL-013 | P1 | NOT_IMPLEMENTED | 024,026 | OPEN | No RQ reminder evidence. | Optional configured interval and expiry UI test. |
| NW-AN-001 | P0 | PARTIAL | 014,026 | OPEN | RQ-03 local lifecycle/audit; real D1 currently empty. | Complete essential events including expiry/failures and approved purpose/retention, reconcile live. |
| NW-AN-002 | P0 | LOCAL_PASS | 013 | OPEN | Optional analytics remains closed; no RQ consent advance. | Approved purpose/notice/consent and browser opt-in/withdrawal staging. |
| NW-AN-003 | P0 | PARTIAL | 015 | OPEN | No new RQ telemetry evidence. | Live taxonomy SPA and polling/dedupe assertions. |
| NW-AN-004 | P0 | PARTIAL | 014,015 | OPEN | No new RQ active-time evidence. | Document/implement active-time model and multi-tab tests. |
| NW-AN-005 | P0 | LOCAL_PASS | 014,018 | OPEN | No live KPI dataset; zero D1 accounts not reconciliation. | Known staged dataset and denominators/windows. |
| NW-AN-006 | P0 | LOCAL_PASS | 014,020 | OPEN | RQ-02 local TEST roles; RQ-01 provider alias not product account. | Real account classifications/test and automation exclusions, environment separation. |
| NW-AN-007 | P0 | PARTIAL | 016,022 | OPEN | Analytics flag closed; no RQ load evidence. | Representative load/drop/outage and collector guardrails. |
| NW-AN-008 | P0 | LOCAL_PASS | 015 | OPEN | No new RQ payload evidence. | Browser network/telemetry and provider log minimization. |
| NW-AN-009 | P0 | LOCAL_PASS | 014,015 | OPEN | No new RQ reconciliation evidence. | Live timestamp/schema/ID/deduplication/environment reconciliation. |
| NW-AN-010 | P1 | NOT_IMPLEMENTED | 014 | OPEN | No landing visitor tracking. | Owner-approved minimal anonymous count if pursued. |
| NW-AN-011 | P1 | NOT_IMPLEMENTED | 014 | OPEN | No acquisition attribution. | Voluntary approved coarse attribution. |
| NW-AN-012 | P1 | PARTIAL | 014 | OPEN | No new RQ cohort evidence. | Mature D1/D7/D14 definition and coverage; reconcile D13 vs D14 design with URS. |
| NW-ADMIN-001 | P0 | LOCAL_PASS | 009 | HOLD | RQ-02 local 52 denials; RQ-04 local RSA + exact owner; RQ-01 unentitled denial. | Fresh live MFA and positive owner; active non-owner, direct admin paths. |
| NW-ADMIN-002 | P0 | LOCAL_PASS | 014,018 | HOLD | Admin flag off; zero live accounts; historical local counts. | Known live synthetic counts, coverage and timestamps. |
| NW-ADMIN-003 | P0 | LOCAL_PASS | 018 | HOLD | No new role UI filter evidence. | Staging owner filters/timezone and real classified fixtures. |
| NW-ADMIN-004 | P0 | LOCAL_PASS | 018 | HOLD | No new live user list evidence. | Real verified login data, owner paging/sort/search. |
| NW-ADMIN-005 | P0 | LOCAL_PASS | 007,018 | HOLD | RQ-03 versioned lifecycle and audit local. | Live owner account confirmation, reason and D1 audit. |
| NW-ADMIN-006 | P0 | LOCAL_PASS | 014,018 | HOLD | No new live usage evidence. | Full taxonomy and aggregate coverage with approved synthetic fixtures. |
| NW-ADMIN-007 | P0 | LOCAL_PASS | 018 | HOLD | No new live export evidence. | Owner-approved export purpose and access/storage/audit checks. |
| NW-ADMIN-008 | P0 | PARTIAL | 016,025 | OPEN | No new RQ analytics monitoring evidence. | Independent total outage/drop health and tested alerting. |
| NW-ADMIN-009 | P1 | PARTIAL | 014,018 | OPEN | No new RQ longitudinal evidence. | Active-user trends, mature/small cohorts. |
| NW-ADMIN-010 | P1 | PARTIAL | 018 | OPEN | No new RQ summary evidence. | Comparative periods and reviewed themes. |
| NW-FB-001 | P0 | LOCAL_PASS | 017,026 | HOLD | RQ-03 own account status only; feedback flag off. | Active and expired verified users submit without protected-data exposure; device UX. |
| NW-FB-002 | P0 | LOCAL_PASS | 017 | OPEN | No new RQ feedback form evidence. | Owner-approved limit/wording and live receipt/escape. |
| NW-FB-003 | P0 | LOCAL_PASS | 017 | OPEN | No new RQ context evidence. | Notice and sensitive text handling; optional context staging. |
| NW-FB-004 | P0 | LOCAL_PASS | 017,018 | HOLD | No live owner triage; admin/feedback closed. | Approved live owner and triage state/search/audit. |
| NW-FB-005 | P0 | PARTIAL | 017,019 | OPEN | No new RQ cleanup evidence. | Live abuse/retention and scheduler/backup verification. |
| NW-FB-006 | P1 | LOCAL_PASS | 017 | OPEN | No new RQ survey evidence. | Invitation wave/dismissal UX in staging if pursued. |
| NW-FB-007 | P1 | LOCAL_PASS | 017,018 | OPEN | No new RQ themes evidence. | Small-group text review before external processing; not automatic anonymity. |
| NW-NFR-001 | P0 | NOT_IMPLEMENTED | 001,019 | OPEN | Draft notice only; no approval/version evidence. | Controller/contact, processing, terms and pre-registration version recorded. |
| NW-NFR-002 | P0 | PARTIAL | 013,019 | OPEN | Optional flags closed; no policy approval inferred. | Owner-approved purpose/basis/processor/retention per data map. |
| NW-NFR-003 | P0 | LOCAL_PASS | 011,013,024 | OBS | RQ-05 local necessary cookie attributes; no actual consent/browser review. | Actual storage/cookies, refusal/withdrawal and notice review. |
| NW-NFR-004 | P0 | NOT_IMPLEMENTED | 019 | OPEN | No E2E rights workflow. | Access/correction/export/deletion through provider, app, exports and backup lifecycle. |
| NW-NFR-005 | P0 | PARTIAL | 019,021 | OPEN | No new RQ retention evidence. | Approved all-data retention matrix, actual jobs and backup expiry. |
| NW-NFR-006 | P0 | PARTIAL | 020,021 | OBS | Gate A temporary credentials removed, private bindings observed. | Secret/access scan, least privilege, key rotation/outage and full isolation. |
| NW-NFR-007 | P0 | PARTIAL | 003,009,010,011 | HOLD | RQ-02–05 local negative tests; live negative fails closed; RCA-05 open. | Independent security review and full live auth/authorization/edge/input/cache tests; no unresolved Critical/High findings. |
| NW-NFR-008 | P0 | LOCAL_PASS | 007,018 | HOLD | RQ-03 local immutable audit and versioned reasons; live audit empty. | Actual audit access, actor/time, retention and config-change reconciliation. |
| NW-NFR-009 | P0 | PARTIAL | 023 | OPEN | No approved actual source rights/allowlist evidence. | Inventory every exposed source/feed and documented permissions before enablement. |
| NW-NFR-010 | P0 | LOCAL_PASS | 022,023 | OPEN | Historical 316 regression tests, no current live product qualification. | Actual source freshness/degradation and confirmed scope. |
| NW-NFR-011 | P0 | PARTIAL | 022 | OPEN | No new live performance evidence. | Agreed workload and measured p95 target, quotas and collector impact. |
| NW-NFR-012 | P0 | PARTIAL | 025 | OPEN | No tested live alarm evidence. | Auth/mail/denial/API/lag/freshness/quota alerts and owner response. |
| NW-NFR-013 | P0 | PARTIAL | 021 | OBS | Controlled D1 migration and preserved originals; scoped Gateway rollback recorded. | Actual restore/revocation reconciliation, provider backups, approved RPO/RTO and drill. |
| NW-NFR-014 | P0 | LOCAL_PASS | 016,025 | OPEN | Local prior fault tests; denied MFA is not dependency-outage exercise. | Controlled provider/D1 outage and telemetry failure with authorized usage. |
| NW-NFR-015 | P0 | PARTIAL | 024 | OPEN | RQ-05 local Chromium logout and live owner desktop observations. | Representative physical Android/iOS, desktop, accessibility and PWA/offline. |
| NW-NFR-016 | P1 | NOT_IMPLEMENTED | 022,025 | OPEN | No new RQ cost evidence. | Aggregate service usage/quota/cost and scaling assessment. |

## 4. URS qualification test matrix (NW-T-001–026)

The grouping below is the original runbook mapping. “Partial” means observations/local tests only; “blocked” is conditional on controlled live prerequisites, not a test failure. No SAT accepted.

| SAT | URS test ID(s) | Current disposition / evidence | Required next live evidence |
|---|---|---|---|
| SAT-01 | 001,002,003 | Partial: Gate B landing, RQ-01 verified sign-in; local callback/replay | Approved synthetic signup/unverified/duplicate/recovery, actual OTP expiry and log review |
| SAT-02 | 004,005,006,007,008 | Blocked: RQ-03 local boundary/state/audit; read-only closed D1 | Real D1 concurrency, exact expiry, lifecycle and cap/pause with eligible synthetic accounts |
| SAT-03 | 009,010,011,012 | Partial/blocked: RQ-01–05; failed MFA prompt repeatability; negative fail-closed observed | Resolve RCA-05; actual cancel/wrong factor/positive repeating; owner + active beta, direct origins and caches, migration/collector mapping |
| SAT-04 | 013,014,015,016 | Local baseline only; optional analytics closed | Approve analytics/consent then live synthetic metric reconciliation and failure cases |
| SAT-05 | 017,018 | Local baseline only; gated features off | Active/expired feedback, owner triage, filter/CSV/audit, abuse |
| SAT-06 | 019,020,021 | Partial: controlled migration and staging isolation observations | Rights flow, credential segregation, real restore and reapply revocations |
| SAT-07 | 022,023 | Local historical regression; no accepted live performance/source scope | Owner-approved sources/route inventory, measured representative load, baseline and regression |
| SAT-08 | 024 | Partial: local browser and desktop logout observations | Physical Android/iOS, supported browsers, accessibility and offline/PWA |
| SAT-09 | 025 | Local fault evidence only | Live alert delivery/ack for agreed fault/abuse scenarios |
| SAT-10 | 026 | Blocked: no live eligible account/trial | Entire new trial to product/feedback/expiry/extension with optional analytics failure |

Reverse coverage: all NW-T-001–026 appear in the above grouping and are linked from requirement rows. Separate formal test records must capture execution date, tested revision/config, expected vs actual, sanitized evidence, deviations and reviewer/owner disposition.

## 5. Risk-based gap backlog (proposed sequence, not owner approval)

| Gap | Priority / proposed severity | Impact / close criteria | Dependency / next owner decision |
|---|---|---|---|
| GAP-01 | P0 / High | RCA-05: intermittent skipped TOTP. Negative fail-closed protects access in observed attempt but reliable privileged authentication unresolved. Provider trace, supported fresh proof in transaction, repeat positives and actual challenge cancellation/invalid code with no session; policy for existing sessions. | Auth0 case 03159711, review supported alternative only if necessary; no weakening of proof |
| GAP-02 | P0 / High | Absent live owner and beta entitlements; cannot perform RQ-02–04 live or lifecycle SAT. Restricted bootstrap and safe synthetic fixture/cleanup, auditable positive and denied roles. | Resolve GAP-01, explicit approved provisioning; no bypass of D1 triggers or broad signup |
| GAP-03 | P0 / High | Complete route, direct-origin, legacy PWA/CDN and cache boundary—including logout/expiry/account swap, device/browser matrix. | Route inventory, owner approved feature/source list; independent security review |
| GAP-04 | P0 / High | Notice/terms and rights workflow not implemented to acceptance (NW-NFR-001,004); policy and full retention outstanding. | Controller/owner review of data map, notice versions, rights and cleanup drill |
| GAP-05 | P0 / High | Source rights, approved feature allowlist, legacy/cutover scope unresolved. | Source inventory and explicit owner approval, unapproved features remain closed |
| GAP-06 | P0 / High | Real backup/restore, key/access separation, operational alert and fail-closed outage evidence incomplete. | Owner recovery objectives and approved controlled drills |
| GAP-07 | P0 / High | Live activation/expiry/cap/concurrency, abuse/rate/recovery, active-user authorization and audit not accepted. | GAP-01/02 + staged synthetic lifecycle, explicit bounded flags |
| GAP-08 | P0 / Medium–High | Analytics/admin/feedback correctness, privacy, failure handling and active time incomplete; live metrics empty. | Approved telemetry/retention, known test dataset, owner authorization |
| GAP-09 | P0 / Medium–High | Representative load, source health, accessibility/mobile and regression acceptance incomplete. | Agreed load/profile, approved live scope, device matrix |
| GAP-10 | P1 / Medium | 9 P1: 2 baseline local pass, 3 partial, 4 not implemented; decide scope and defer with rationale. | Owner review; do not silently discard or treat as P0 acceptance |

Severity is proposed for review, not a finding of an exploited vulnerability. The source/rights and privacy decisions can advance independently of the provider RCA; tests relying on privileged live access cannot. Keep staging registration closed and all currently closed flags unchanged until separately authorized.

## 6. Mandatory release gate assessment

| URS gate | Status |
|---|---|
| All P0 verified or explicitly dispositioned, no unresolved Critical/High security/privacy blockers | HOLD |
| Auth/entitlement direct API and cache bypass | HOLD — local and partial staging only |
| Regressions and performance/load | HOLD — historical local pass; representative live load absent |
| Source permissions and approved feature scope | HOLD |
| Notices, processing/consent, retention and controller approvals | HOLD |
| Owner MFA/recovery, backup restore, rollback, cap/pause | HOLD — partial operational evidence, RCA-05 and live lifecycle open |
| Admin/retention metric reconciliation and coverage | HOLD — local only/subsets |
| Staging acceptance and explicit owner approval | HOLD |
| Production smoke before public marketing | NOT RUN / not authorized |

## 7. Recommended next work while Auth0 responds

1. **Privacy & Data Governance Qualification**: review NW-NFR-001/002/004/005 and AUTH-009 against owner decision register; draft/resolve processing map, rights/retention test protocol and notice/version gap, with owner review. No legal compliance determination.
2. **Route/Source Inventory Qualification**: compare allowlist, legacy origins, service-worker/cache and source permissions; prepare negative matrix with status/headers and real browser evidence; no live enablement.
3. **Operational Qualification preparation**: plan isolated synthetic restore, alerting, cost/load and device evidence. No live restore, secret changes or deployment without approval.
4. When Auth0 responds: re-open approved C3 staging protocol, correlate provider trace and prove fresh positive and negative challenge behavior; then separately approve restricted owner/test fixture and execute live RQ-02–05 and SAT-01–10 in sequence.

**Decision:** RTM ID/priority traceability complete; qualification evidence incomplete. Gate C3 and Public Beta release remain HOLD. No owner decision is inferred from this report, and no new test run or deployment is claimed.
