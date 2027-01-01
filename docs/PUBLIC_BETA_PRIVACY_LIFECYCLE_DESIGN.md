# NordicWatch — PDQ-02 Data Lifecycle & Privacy Controls Design

**NW-DES-PDQ-002 v0.1 · 2027-01-01 · Design candidate / owner review required · NOT DEPLOYABLE**

## 1. Scope and baseline

Input: NW-URS-PB-001 v0.1, [PDQ-01](PUBLIC_BETA_PRIVACY_QUALIFICATION.md), [RTM gap assessment](PUBLIC_BETA_RTM_GAP_ASSESSMENT.md), [owner decisions](PUBLIC_BETA_OWNER_REVIEW.md), [staging runbook](PUBLIC_BETA_STAGING_RUNBOOK.md). Baseline development commit `f2a87dc07181c40de3259c740df1a9fabf18f18e`. Read actual gateway, identity, store, access, analytics, feedback, admin, identity schema and all three beta migrations. 13 beta tables, two identity tables; PDQ-D01 validates all 12 declared FK relationships and explicitly identifies semantic references. No new live inspection. Prior PDQ-01 44/44 local; PDG-01–06 remain open. No P0 release disposition changed.

Objective: define a reviewable design for subject rights, secure disposal, retention, audit integrity, consent history, re-registration and restore reconciliation. Do not equate revoking access, disabling optional analytics, setting a privacy restriction, deleting rows or anonymizing aggregates. These are separate controls and must have separate evidence. No runnable production module, D1 migration, provider API call, scheduler enablement, provisioning, privacy policy acceptance or live deployment in this phase. The new executable design contract is a test-only synthetic model, not an actual lifecycle implementation.

## 2. External design constraints

- [GDPR official text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/): apply the applicable conditions/limitations of Articles 12–22, including processor/recipient notification under Article 19 as applicable; storage limitation and accountability (Art. 5), privacy by design (25), processors (28), security (32). Portability is conditional, not identical to access. Rights restrictions/holds have a defined basis/scope/review; no blanket exception for immutable logs/backups. Confirm with owner/legal review (PDQ-01 section 2). Rights response timing and any extension handled under Article 12(3), not a fixed 30-day software timer.
- [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [restore API](https://developers.cloudflare.com/api/d1/time-travel/methods/restore/): provider describes restoring within plan-dependent history (currently 7 days Free / 30 days Paid for supported storage); restoring to a prior point destroys later live data and does not erase older bookmarks. Actual plan, subsystem, retention, replicas, backups and restoration options must be verified before an approved drill. Do not use restore as erasure mechanism or assume deletion propagates to history.
- [Auth0 Support: update/delete users](https://support.auth0.com/center/s/article/Bulk-update-users): provider supports individually targeted user management. Review exact tenant/connection, available privilege/scopes, session and token revocation, provider retention and proof of absence before integration; no broad credential grant or batch delete. Deleting a provider identity is not proof of provider log/backup erasure. No assumption which APIs are available on B2C Essentials, or that deleting a profile terminates every SSO/session. RCA-05 stays open.

## 3. Proposed control architecture

Separate user access plane, case/control plane, worker execution and restore authority. Do not introduce a public erasure endpoint or privileged provider Management API access to the existing Gateway, browser or Auth0 Actions.

```text
Verified rights request -> restricted case register -> scoped review + versioned approval
                                                |
                           independent privacy journal / restore authority
                                                |
                             durable intent -> local access/write fence
                                                |
                      isolated executor (bounded environment and subject)
                   /         |         |         |          |         \
                 Beta D1  Identity D1 Auth0   Audit store  Copies   Recipients/
                 + events + sessions  adapter  /exceptions & exports backups
                   \___________ verified step receipts / retry __________/
                                                |
                         completion or restricted residual / owner response
```

| Component | Trust boundary / candidate responsibilities |
|---|---|
| Request intake | Verified service identity or restricted contact process for expired/provider-only/no-app account; secure case reference; no public lookup by email or user-supplied subject. |
| Case register/control service | Private, restricted, independent of subject-data restore; environment pinned at service/config level; encrypted scoped identity mapping and request details, case version/CAS, deadline, approval, disposition, expiry. Separate from operational Admin UI/CSV and product logs. |
| Independent privacy journal | Separate restore authority (not rolled back together with beta or identity DB); monotonic sequence, authenticated receipts, key version, high-water mark, integrity verification and retention limited to operational/restore need. Access restricted; store only minimum identity correlator required. Choice of service, durability, integrity and key management is an implementation decision, not a deployed product. |
| Local fence and generation | Candidate additive beta privacy state keyed to exact environment/issuer/subject and account ID, verified against trusted mapping; lifecycle restriction separate from entitlement and current status. Enforce in activation and every read/write path. Identity generation/session revocation and callback fence, including provider-only login. |
| Executor | Private, no generic SQL endpoint, subject-specific allowlisted operation, idempotency key and version guard; per-store step receipt, bounded retries, no blind replay on unknown result. Credentials separate by environment and operation, minimal scopes; no owner authorization bypass. |
| Restore operator | Separate approval and outage control, read-only verification of authoritative journal and restore generation before an explicit release. If external authority unavailable, keep restored systems inaccessible. |
| Audit and notification | Minimal case receipts separated from subject registry, restricted exception records, secure responses and recipient acknowledgements. No raw tokens, arbitrary SQL, response bodies or unnecessary identifiers in evidence. |

For a one-person owner operation, an explicit separate approve/execute confirmation, scoped short-lived access and immutable activity evidence is the minimum proposed separation; independent reviewer where available. Owner must approve exception practice. Current C3 owner authentication is not yet deterministic; no live privacy executor authorization until qualified fresh owner proof. Rights intake and timely manual handling must not be contingent on access to product.

## 4. Data contracts and state machines (logical, no migrations yet)

Proposed entities (exact storage and schema to be reviewed before implementation).

| Entity | Minimum fields | Safeguards |
|---|---|---|
| privacy_case | random case_id, type, env, scoped encrypted target ref (issuer/sub/account id or verified provider-only ref), identity_verified_at, intake/due_at, version, status, approved action and policy version, restricted contact ref | no free-text data dump; explicit role and exact subject verification; never bind account by email alone |
| privacy_scope_decision | case_id, store/category/operation, outcome and basis code, retained fields, reviewer, hold/review_until, allowed recipients and purposes | exceptions per store/field/time; expiry/review mandatory; case-specific legal judgment |
| privacy_barrier | environment, exact subject ref, account_id if present, restriction status, epoch/generation, version, case ref, expiry/review where applicable | activation and mutation gates use same authoritative beta transaction/CAS; no mutable user metadata, no fallback on missing/unavailable state |
| privacy_step | case_id, fixed step_id, operation/idempotency ref, expected version, status, attempts, last_error_code, evidence_ref, verified_at | monotonic or explicitly reviewed retry, response reconciliation, no full provider payloads |
| privacy_journal | sequence, action type, scope ref, effective UTC, generation, case/receipt ref, policy version, signature/integrity metadata | independent from subject DB backups; tightly scoped keyed correlator if needed; not indefinitely retained |
| consent_history / notice receipt | separate receipt id, subject, notice version/presentation, terms version/acceptance as applicable, optional analytics policy, grant/withdraw action and server UTC | distinct choice and receipt; never infer consent from terms, access or continued use |
| retention_policy and job_run | policy id/version, approved scopes, purpose, field/time anchor, duration, clock/cutoff convention, hold rules, approval; job run id, scope, cutoff, counts, errors, receipt | explicit environment and dry run; no configurable arbitrary table or SQL string |
| export/copy register | case or approved operational export ref, recipient, minimal fields, created/expiry, delivery and destruction receipt | secure time-bounded delivery, no publicly accessible artifact, avoid backup copies of export packages |

Candidate workflow states:

```text
RECEIVED -> VERIFIED -> REVIEW -> APPROVED -> FENCING -> FENCED
                         |          |                    |
                    DENIED/PARTIAL  |                EXECUTING
                                    |                    |
                                  CANCELLED*        RETRY_REQUIRED -> EXECUTING
                                                         |
                                                    VERIFIED_STEPS
                                                         |
                                            COMPLETE / COMPLETE_WITH_RESTRICTIONS
```

*Cancel before effective destructive action only; after erasure, never “undo” via restoring erased data. Case withdrawal/closure is distinct from lifting a restriction. No state transition may infer legal approval; versioned reviewer decision required. Non-destructive cases (access, portability, correction/objection) use only relevant transitions and steps; no automatic deletion or account suspension merely because a request was made. Restriction, erasure, objection and approved correction use explicit case-scoped rules. Identity verification is proportionate and does not require the user to disclose secrets; do not make a new account solely to exercise a right. Maintain deadline/escalation even while vendor steps retry.

## 5. Subject rights design

| Right / capability | Design | Verification |
|---|---|---|
| Access (Art. 15 conditions) | Discover records by trusted exact issuer+subject, mapped beta ID and consent subject; include purposes, categories, recipients, retention and available relevant data; provider/exports/support separately; redact other subjects and protected secrets | two identities, expired/provider-only, other-account leakage, identity collision, secure delivery, no token/OTP/MFA seed/session secret in response |
| Portability | Separate eligibility review (basis/automated conditions); structured JSON/CSV for relevant supplied data, not an indiscriminate database dump | field contract, scope, export encoding, time-limited authenticated retrieval |
| Correction | Verify change through authoritative provider and verified subject; ensure unique email and no account linking by a new email alone; propagate only to approved stores and recipients; revoke affected sessions and reacquire fresh credentials as appropriate | stale request, email collision, wrong subject, pending identity change, failed provider update leaves safe state |
| Restriction/objection | Purpose-specific restriction and review deadline, no processing outside approved exception; objection adjudication and tracking; notify before lifting restriction where applicable | check every affected read/write/job/export and restriction lifecycle; no blanket denial of rights interface |
| Erasure | explicit decision per category and exception; durable intent plus fence first, then scoped deletion and verified receipts, notify recipients as required | independent stores, retries, audit, restore, hold and unrelated account invariants |
| Withdrawal | preserve ordinary product access; stop optional event ingress; remove consent-linked raw rows; record minimum receipt; any other data separately governed | before/at/after policy version change, disabled collection, two users, stale queued event and restore |
| Response | secure channel and minimal case details, verify delivery, explain residual/exception and remedy; escalate overdue cases | due date, extension notice, partial results and discrepancy review |

## 6. Erasure sequencing, failure modes and race controls

### 6.1 Candidate orchestration

1. Confirm exact trusted target (environment, issuer, subject, mapped immutable ID); independently confirm mapped role from authoritative account data, not supplied by caller. Explicitly reject sole owner, privileged identity or scope mismatch in ordinary executor, handle separately with continuity/recovery approval. New provider-only identity cannot be linked by email; verified case may have no beta row.
2. Versioned approval includes policy, case scope, candidate retention exceptions and data stores. Freeze automatic regrant for the subject. Durable independent journal intent must be written before irreversible work; if authority cannot be confirmed, do not proceed. While local fence is pending, do not begin data deletion. Design recovery for intent-without-fence (retry and alert). For urgent uncertainty, keep relevant ingress closed until reconciliation. Do not promise atomic writes across distinct stores.
3. Install local authoritative barrier in same serialized beta transaction as gate/state change; compare case/version, reject duplicate/racing activation within the statement, not via a separate read check. All auth callback, /beta/activate, account, product assets/feed, preference, metrics, feedback, survey, entitlement/admin change and export paths must consult/recheck the fence. Existing gateway uses primary-first sessions, but that is not a cross-DB atomic transaction. All async writes and retries must recheck inside their local transaction. Use generation fencing for sessions and jobs; prevent stale work after restriction.
4. Revoke all local sessions for exact issuer+subject and record generation before destructive operations. Current `auth_flows` has no subject link before exchange: do not infer subject from a flow cookie. It is not possible to selectively enumerate pending flows by subject from the current schema. Recheck barrier after provider callback verification and before local session issuance and activation; pending flows expire, and recovery discards all old flows/sessions. Check current fence on every protected request even if identity session created by a race. In-flight data already sent cannot be recalled; qualify cancellation/drain and concurrent writes/reads, define cutoff semantics. Do not rely on asynchronous stale replica checks or a single read at route entry.
5. Freeze optional ingestion and exports; resolve scope-specific holds. For physically removed records, execute bounded local child-first transaction with audit plan as below and verify no dependent subject references remain. No direct wholesale database deletes, no disabling existing triggers, no arbitrary SQL endpoint. For external store steps, credentials restricted to the approved exact subject; use read-back and reconcile idempotency/unknown outcomes before retry. Provider account deletion/revocation is separate from application session deletion. Do not retry unidentified or broad operations.
6. Verify all receipts against environment/subject, case version and scope. No “complete” based on a 200 or no rows from one component. If one fails, state RETRY_REQUIRED and retain access/processing fence; reconcile; no new signup for that scoped pending subject. Complete with restrictions only with approved basis, restricted residual and review date; notify user accurately.
7. For finalized erasure, minimize retained case mapping and keyed suppression entry to necessary approved purpose/restore window, and expire it after all relevant backup or replay sources age out (unless separately justified/legal hold). Never hold raw email or hashes indefinitely to enforce one trial. An HMAC correlator is still pseudonymous personal data when linkable, not anonymity. Separate key custody, scope by env/issuer, avoid email-only correlator, define rotation and handling of old backups. Re-registration rule needs explicit owner decision: new provider subject with same email cannot automatically be matched once identity deleted. Keep cumulative signup cap unchanged (no counter decrement) and never silently resurrect an old grant. Default: public signup remains closed until policy for re-registration after approved erasure is agreed; don't introduce indefinite fingerprinting/blacklists.

### 6.2 Current schema coverage and migration constraints

| Store / existing table | Key or semantic references | Subject erasure / retention design |
|---|---|---|
| accounts | id, unique issuer+subject/email; referenced by 10 FK columns (see test D01) | delete only after child/link disposition; no blanket cascade, owner separate |
| entitlements | account_id, actor_id FK; reason | revoke/fence then remove owned entitlement if approved; owner actor linkage separately reviewed |
| lifecycle_events | account_id FK | remove eligible subject events; aggregate nonidentifying count if approved |
| beta_settings | actor_id non-FK, reason, enrolled | preserve configuration, cumulative counter; review actor/reason references; no reset |
| account_login_events | account_id FK, environment | delete scoped eligible events; separate age policy |
| account_denials | account_id FK, environment | delete scoped eligible events; reason/category only |
| analytics_preferences | account_id FK, subject_id unique | capture mapping before removal; restrict processing; remove eligible mapping once children cleaned |
| analytics_sessions | subject_id FK | delete before preference mapping; last_at cutoff |
| analytics_events | subject_id FK, environment | delete eligible events before preference mapping; age purge separately |
| analytics_health | no direct subject key | review indirect linkability; no subject-directed arbitrary delete |
| beta_feedback | account_id and actor_id FK, id maps to audit target | locate triage audit references before delete; free text from other records may require reviewed redaction |
| beta_surveys | account_id FK | remove scoped owned surveys and comments; distinct env/wave |
| admin_audit | actor_id FK; polymorphic target_id (account/feedback/NULL), previous/new values and reason | immutable triggers currently block delete/update. Identify typed target links, JSON/free text and actor refs; no trigger bypass. Design separate approved audit migration/expiry and any legally justified restricted residual before subject removal. |
| identity_sessions (identity D1) | session hash, issuer+subject | scoped revoke/delete all sessions, generation guard |
| auth_flows (identity D1) | browser_hash/state/verifier/nonce, no subject | consume/expire; post-auth verified fence; global invalidation at restore, no subject inference |

FK map is a dependency inventory, not evidence that the planned delete flow works. Child order: analytics events and sessions -> preferences; feedback/survey, account login/denials, lifecycle and entitlements; independently handle admin_audit actor/target and semantic links, free-text references, copies; accounts last when scope permits. Audit target references include feedback IDs, not just account IDs. Cross-user fields (actor/reason/comments) require reviewed per-field treatment, not deleting other persons' records indiscriminately. Subject-linked analytics need join to current mapping before cleanup. Environment tagging is mixed: some tables have no environment field because physically separate databases are expected; exact database/binding identity is essential, not merely a query predicate. Keep staging/prod physically and logically separate. Legacy audit reasons may contain PII; no guarantee that a pseudonymized actor ID anonymizes free text.

### 6.3 Audit redesign principle

Current application-level immutability is valuable and must not be weakened to implement erasure. Proposed future schema version: separate subject registry (encrypted link, finite retention) from structured audit events with opaque refs, typed action/target, bounded categorical reason, timestamp, policy version and integrity proof. No free-text email/OTP in new audit. Make audit append-only within approved retention period; a separate authorized, bounded retention/archival operation removes expired segments or transforms approved legacy fields with a minimal disposition receipt. Preserve evidence of controlled transformations without retaining the original personal data indefinitely. No blanket “audit exempt” or automatic claim of anonymity. Design migration with new parallel schema, reference mapping, reconciliation of counts and integrity, and controlled cutover; old backups restricted until expiry; no actual trigger removal at PDQ-02. Existing audit rows remain protected until reviewed legal/technical disposition; if unresolved, case cannot claim full removal. Test owner actor references, target feedback, free-text accidental PII, retention holds, cross-user records and tamper/access.

## 7. Retention and anonymization design

Policy-as-data with reviewed immutable version, fixed scopes/anchors, duration, authorized environment and purpose; no arbitrary SQL or caller-provided cutoff. Trusted UTC, cutoff calculated from policy, strict older-than for age purge; expirations used as authorization boundaries deny at equality (flow/session expires_at <= now). Evaluate hold scope, expiry and reviewer in the same mutation transaction. Reject policy missing/unapproved, invalid clock, excessive scope or uncertain store identity. Preview count only in restricted operator view, compare approved policy and max batch count, execute bounded batches idempotently; recheck candidate at delete time; expected count can change legitimately in concurrency, record discrepancies, monitor partial failures and retry safely. Do not purge solely to satisfy a test in real DB.

| Category | Proposal from PDQ-01 | Design anchor / open decision |
|---|---|---|
| Auth flow/session | 10m / up to 30m | expiry <= now; scheduler latency and no stale session |
| Unverified/provider-only identities | 7d for unused unverified identity | last verified activity/status and no provider dependencies; do not erase verified unentitled users under unverified rule; tenant capabilities to verify |
| Inactive expired accounts | review after 90d | verified non-returning and entitlement expiry; no automated delete until basis, account policy and scope approved |
| Login/denial | initial 90d | occurred_at; purpose separation and exceptions |
| Optional raw events | 90d | occurred_at; earlier withdrawal; stale policy data cleanup and receipt separately |
| Optional session | bounded inactivity/lifecycle | last_at; choose approved expiry separate from raw data; consent state |
| Preferences, request/notice receipts | owner decision | retain minimal approval/legal evidence only; not indefinite |
| Feedback/surveys | six months proposed | approve calendar vs integer days (currently staging handler uses strict 30–365 whole days); created_at/occurred_at rather than triage extension by default |
| Audit/security | initial 90d | occurred_at with justified scoped exceptions; separate archival lifecycle |
| Aggregate | up to 12mo if truly anonymous | reidentification assessment, suppress small cells and differencing; owner-approved threshold; retention otherwise as personal data |
| Log/export/support copies/backup | vendor/store specific | approved duration, deletion/delivery receipts and restoration control |

Anonymization design: aggregate only constrained dimensions, enforce a reviewed minimum cohort threshold and anti-differencing policy, no subject IDs, raw text, unique timestamps or exact rare routes; small-group output suppressed. A threshold alone is not proof of anonymity. Pseudonymized events and keyed journals remain governed. Terms/notice presentation and terms assent stored independently of optional consent; policy revision stops old events immediately; approved cleanup after withdrawal or stale policy; test that ordinary access and feedback remain available without optional choice.

## 8. Restore & resurrection prevention

**Key risk:** a restore of beta DB or identity DB can resurrect accounts, consent, deleted personal records or revoked sessions, including stale audit state and new cap grants. Provider backups may also contain removed data. Proposed rule: never reopen restored DB directly.

1. Approve bounded recovery target, schema/bindings, provider capabilities and actual backup policy (RPO/RTO still proposed 24h/4h). Capture current authoritative privacy-journal sequence and integrity, independently stored from DBs being recovered; includes erasures/restrictions, revocations and consent withdrawals, including retention cleanup decisions necessary for restore.
2. Close gateway and every alternate ingress/worker consumer/admin export/scheduled job; confirm inaccessible; cancel/drain in-flight operations and hold new control changes or record them in the authority. Restore in isolated quarantine (or approved isolated alternative if provider only supports in-place rollback); never test against production. Provider notes later live writes are lost; assess reconciliation of unrelated newly created account/trial/audit records, cap and lifecycle before release. Multiple stores are not atomic.
3. Load authoritative high-water mark, verify continuity/integrity and scope across all applicable stores; if absent, stale, out-of-order, corrupt or unverifiable, remain closed. Replay all still-relevant privacy decisions newer than snapshot or whose effect is missing; reapply fences, scope restrictions, deletion/withdrawal and revocation idempotently, no provider account recreation. Consider older decisions still relevant even if timestamp precedes snapshot. Reconcile retained decision data with backup age and key rotation; if a correlator expired while a backup remains, fail closed and escalate.
4. Invalidate all restored local auth flows and sessions, advance recovery generation and ensure no stale provider evidence can create privileged access on reopening. Require fresh verified sign-in per approved policy; owner TOTP RCA remains a prerequisite. Re-evaluate current consent version and do not process restored opted-in rows if later withdrawal or policy change.
5. Reconcile every restored dataset and approved retained exception. Negative tests: deleted subject cannot access or reappear through automatic activation; restricted subject cannot reprocess; withdrawn analytics remain off; expired grants don't revive; unrelated account survives with correct entitlement; no counter reset; no old sessions or cached content; confirm real provider/edge and backups independent.
6. Close replay to a verified final journal head while no unaccounted concurrent governance operation can commit; check receipt per store, data integrity, remaining failures and RPO/RTO. Explicit owner/reviewer approval before open, not automatic. Preserve restricted recovery record, do not put subject details into GitHub. If journal, provider or reconciliation fails, stay isolated; no security bypass for RTO.

A completion receipt may distinguish active data removed while restricted backup history awaits vendor expiration. Do not declare complete physical erasure without provider evidence; confirm how backups are kept beyond use until expiry and what notices/exception rationale are appropriate. The journal itself is personal data when linkable; retain the minimal correlator only as long as needed for all restorable copies and reviewed exceptions.

## 9. Qualification design / planned RTM overlay

The following IDs trace to PDQ-01 protocol PDQ-02A–H and the URS. Executed tests PDQ-D01–09 are design review aids only; do not substitute for actual application, real D1 or provider qualification.

| Design control | URS trace | Local design contract or observation | Required implementation acceptance / negative tests |
|---|---|---|---|
| DL-01 exact target/authorization | AUTH-008/009, ADMIN-001, NFR-004/007 | D02, D01 | actual verified subject/role, admin step-up/re-auth, scoped service credentials, ID collision, wrong env, owner safeguard, version/CAS and unauthorized requests |
| DL-02 access/portability/correction | NFR-004, AUTH-009 | design only | full own-subject response and conditional portability, other subject denied, provider-only/expired, due dates, correct provider propagation/collision, secure delivery |
| DL-03 durable fence/revoke | AUTH-006/009, TRIAL-002/005/010, NFR-014 | D03/D04 | real gateway, all routes/background writers, concurrent activation/session creation, in-flight handling, stale cache and failed dependency |
| DL-04 deletion orchestration | NFR-004/005, AUTH-009 | D01/D05/D06 | actual isolated D1 child order, audit migration, provider verification, per-store fault injection after each step, retry/idempotency, scoped exceptions, recipient/copy verification |
| DL-05 retention | NFR-005, AN-001/009, FB-005 | D07 and historical PDQ-01C/E | per-store cutoff ±1ms, hold and expiry, policy changes, scale/batch/clock, idempotency, concurrent mutation, scheduler alerts |
| DL-06 audit / anonymization | NFR-008/005, ADMIN-007, FB-007, AN-008 | D01 / design only | controlled migration, tamper negatives, reference/free text cleanup, audit expiry and archival, small cohort and differencing attack evaluation |
| DL-07 preferences/policy receipts | NFR-001/002/003, AN-002/008 | prior PDQ-01A/B | terms/notice and consent separated, no optional ingestion before current grant, withdrawal, restore and delayed event race |
| DL-08 restore authority | NFR-013/014, AUTH-010, TRIAL-011/012 | D08/D09 | real isolated restore, journal continuity/integrity, all stores including backup/copies, stale/corrupt/missing authority, regrant and revoked cookies, cap/trial integrity, RPO/RTO and owner-approved reopening |
| DL-09 legal/processor/copy approvals | NFR-001/002/004/005/006, NFR-009 | PDQ-01 draft | approved controller/basis/recipients/transfers, actual vendor capabilities, rights case manual channel and source rights assessment |

### Execution evidence (local design-only)

[public-beta-privacy-design.test.mjs](../tests/public-beta-privacy-design.test.mjs) contains no provider calls, runtime bindings, deployable endpoint, D1 mutation or production data. D01 inspects actual migration SQL in in-memory SQLite (verified normalized text against pinned repository). D02–D09 are illustrative proposed in-memory policy contracts; simulated booleans/receipts are assertions, not actual authorization or cryptographic/transaction guarantees. They test target/environment mismatch, version, fence and generation, completion and exception checks, retention cutoff, independent restore freshness and synthetic replay. They intentionally do not claim testing of actual gateway races, journal durability, data deletion/correction or provider API/backup behavior. No code change in application runtime.

Final combined local run: **53/53 PASS, 0 failures, 0 skipped (44 prior-suite tests rerun + 9 new design checks)**. Node v24.24.0, same retained source/dependencies as PDQ-01 (actual migrations and PDQ-01 new test normalized text checked against current pinned repository; not full repository clone), two existing local Chromium scenarios, synthetic identity/database and model. No real data. Command:

```sh
NW_CHROMIUM_PATH=/tmp/chromium node --test tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-privacy-qualification.test.mjs tests/public-beta-privacy-design.test.mjs
```

| Test | Result | Scope |
|---|---|---|
| PDQ-D01 | PASS | Schema inventory, declared FK edges, semantic references, separate identity schema |
| PDQ-D02 | PASS (model) | exact subject/environment, privilege, fresh proof, stale version; owner excluded |
| PDQ-D03 | PASS (model) | durable intent and fence required before receipts/completion |
| PDQ-D04 | PASS (model) | close on unavailable authority, old session generation, active fence or restore |
| PDQ-D05 | PASS (model) | partial cross-store success not complete; verified retry and unrelated subject rejected |
| PDQ-D06 | PASS (model) | explicit restricted exception/review, completion with restrictions distinct |
| PDQ-D07 | PASS (model) | policy approval, strict cutoff, scope isolation and hold |
| PDQ-D08 | PASS (model) | replay head and release prerequisites; missing/stale authority blocks reopening |
| PDQ-D09 | PASS (model) | erased data removed on synthetic replay; unrelated subject retained and old session denied |

## 10. Decision register and implementation sequencing

| Decision | Owner review required |
|---|---|
| PD-D01 | Controller/contacts, processing purposes/grounds, notices, rights/retention exceptions, manual expedited process (PDG-01/02; D05/06). |
| PD-D02 | Approve exact independent journal design, retention/correlator/key lifetime, failure behavior and backup reconciliation; separate control-plane datastore and operator access. |
| PD-D03 | Approve no-repeat-trial/re-registration after erasure (keep cumulative cap, no indefinite identifier storage); opt-out cannot cause trial cancellation. Distinguish provider-only vs beta accounts. |
| PD-D04 | Approve audit redesign/legacy migration, bounded retention operations and explicit exception handling; no old trigger bypass. |
| PD-D05 | Approve per-store anchors/retention/holds, purpose-specific consent receipts, aggregate disclosure threshold, expiry/schedule and incident/recovery metrics. |
| PD-D06 | Verify provider/Auth0/Cloudflare/other processor plan capabilities, contracts, log/copy/backup limits, authorized scoped Management API if required; no broad permissions. |
| PD-D07 | Approve development/isolated synthetic environment, migration+rollback design, separate production rollout later. No live owner/worker/D1 write before C3/relevant explicit authorizations. |

Proposed implementation increments (not authorized by this document):
1. **PDQ-03A**: Privacy Case Register + independent authoritative journal interface, versioned state machine, local synthetic tests; no deletion adapter or exposed endpoints.
2. **PDQ-03B**: beta/identity fence, generation and anti-regrant guards with exact-subject scoped transactions; concurrency/failure tests, gated candidate migration.
3. **PDQ-03C**: rights exports/correction, deletion executor and audit-compatible migration/retention; all mocks first, fault injection, plan preview. No bypass of immutable audit.
4. **PDQ-03D**: retention jobs, consent/terms receipts, provider adapter qualification in an approved isolated synthetic tenant/DB and controlled restore drill after approval; complete operational and privacy SAT.
5. **PDQ-04**: qualified evidence, RTM delta, approved policy/notice, independent review and deployment/change control; no public signup until mandatory gates documented and accepted.

**Disposition:** PDQ-02 design candidate documented and local design-contract checks passed. Formal design acceptance and real implementation qualification HOLD. No Auth0, staging, production or privacy-policy change; RCA-05 / Gate C3 / Public Beta HOLD. D05/D06/D09 OPEN; D10 release not granted.
