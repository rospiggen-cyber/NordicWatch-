# NordicWatch — PDQ-03C Data Subject Rights, Secure Export & Erasure Executor

**NW-PDQ-PB-003C v0.1 | 2027-01-02 | Local synthetic candidate | NOT DEPLOYABLE**

Baseline: `a9ab5c9090287f3b47c860a8047216cfcfefe67e`. Inputs: [PDQ-02](PUBLIC_BETA_PRIVACY_LIFECYCLE_DESIGN.md), [PDQ-03A](PUBLIC_BETA_PRIVACY_CASE_REGISTER.md), [PDQ-03B](PUBLIC_BETA_PRIVACY_FENCE_QUALIFICATION.md), [RCA-05](PUBLIC_BETA_C3_RCA05_PROVIDER_FINDINGS.md). Scope: approved-case execution preview, serialized fixture operations, bounded encrypted exports, limited correction, exact-subject erasure, read-back evidence, partial failure and restricted residual. No live data, worker bindings, D1 migration, Auth0 calls, real data export, irreversible live action or release approval.

## Design and constraints

[GDPR official text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) — Arts. 12–20, 25 and 32 inform the design; access and portability have distinct scope and conditions, correction/erasure require case-specific disposition, and recipient communication and rights of other persons must be assessed. This candidate neither makes legal decisions nor validates completeness of a real rights response. Controller/legal approval remains required.

[rights-executor.mjs](../tools/privacy-candidate/rights-executor.mjs) contains isolated synthetic Node SQLite DDL and synchronous single-executor prototype. Three databases with explicit synthetic schema markers and a shared fixture authority ID:

| Store | Candidate content |
|---|---|
| Control | case/job mapping, versioned plan and hash, unique command, per-scope intent/attempt and append-only verification receipts, encrypted export envelope |
| Beta fixture | account/opaque subject, enum label, preferences, events and feedback, real SQLite FK relationships |
| Satellite fixture | mock identity/provider/copies/recipients/audit/backups rows, opaque subject/account, immutable audit/backup triggers and restricted flag |

Not actual provider or backup storage. Preparation is a no-effect preview of ordered scope IDs; no SQL or arbitrary field selector from caller. Target is exact environment/issuer/subject/nullable account ID, verified against trusted fixture registry; sole owner target excluded, provider-only target supported for non-correction rights. Actor scope and synthetic recent identity/MFA assertions rechecked throughout; no actual Auth0 authentication or user-controlled principals. Each plan is bound to approved case version, policy reference and normalized parameters. ERASURE requires exact-case full-processing barrier, reconciled, generation >= 2. CORRECTION requires dedicated correction-hold assertion (mock only, **not** a new PDQ-03B authority feature). PDQ-03A/03B interface tests use actual local register/fence reads via explicitly synthetic adapters; the adapters attach trusted target/scope/case information. The production equivalents must expose authenticated immutable bindings and serialize approvals/cancellation/fence/execution. No claim that current interfaces cryptographically prove those bindings or can prevent a cross-store race.

### State and receipts

```text
APPROVED case -> PREPARED job (plan only)
                 -> EXECUTING / scope INTENT committed
                     -> scoped local or mock mutation -> read-back -> VERIFIED receipt
                     -> RETRY_REQUIRED on failure; inspect read-back before repeat
                 -> VERIFIED_EFFECTS / VERIFIED_WITH_RESTRICTIONS
                 -> EXPORT_READY -> EXPORT_CONSUMED (export only)
```

The case register stays independent; no automatic case COMPLETE or fulfilled response. Even final job state always has `responsePending: true`: an effect receipt is not a legal response, delivery acknowledgement or physical erasure proof. Case expiry/notice/recipient/proof review remains required. Receipt unique per job/scope, records outcome, count, opaque evidence and time; triggers block updates/deletes. Plan hash detects changed trusted plan, but is not keyed tamper evidence; control DB is trusted, not an independent signed journal. No immutable checkpoint, restore authority, concurrent executor lease, distributed transaction, retry scheduling or guarantee of exactly-once external side effects. One synchronous executor is the qualification scope. Crash windows between stores remain; retry reconciles actual fixture read-back, detects receipt mismatch and does not blindly repeat verified actions. Reappearing records block final verification; no automatic new deletion based on historical approval. Failure after effect may leave partial state with active fixture barrier; no automatic lift, case closure or compensation by resurrecting data.

## Access / portability / secure export

- Access projects only allowlisted synthetic supplied fields, preferences, category/activity and satellite summaries with clearly fixture-only processing metadata. Portability separately requires reviewed eligibility and returns narrower supplied label/feedback categories; excludes derived/security/preference and provider summaries. Fixed enum checks fail closed on unexpected data; no arbitrary text, identifiers, secrets, other-person raw data, tokens, full SQL rows or third-party secrets in package. Cap 64 KiB fixture JSON. Actual field inventory, purposes/legal basis, recipients, retention, third-party redaction, export size/format and delivery are not qualified.
- AES-256-GCM using injected 32-byte key, random 96-bit IV, AAD binds authority ID, job, case/version, exact opaque target, plan hash and expiry. Local DB contains ciphertext/IV/tag, not plaintext. Five-minute fixture delivery window: exact approved subject with recent verified identity can redeem once; transaction checks current approval, authentication assertion, expiry and integrity, then removes encrypted envelope and marks consumed. No public URL/email attachment, no actual delivery network, no token issuance; caller must protect returned plaintext. At expiry access denied; expired encrypted packages remain pending retention/purge design; logical blob removal is not secure disk/backup disposal. Production key custody, rotation, transport, rate limits, secure delivery/recovery, response receipt and independent authorization still open. One-time retrieval can consume before actual network delivery; recovery/reissue requires approved workflow. Tamper/wrong-key tests prove cryptographic rejection in fixture, not complete storage hardening.

## Correction and erasure

Correction is deliberately limited to a synthetic non-identity enum label and an old-value compare-and-set on mock provider then beta. No email change, authentication identity relink, actual profile or real recipient update. Changed old value denies; partial provider success blocks finalization until reviewed and verified. Immutable historical audit remains unchanged. Actual correction holds and propagation policy, provider email verification/collision/re-auth, audit correction annotations and recipient notice require separate approval and tests.

Erasure scope order: identity -> beta (events/feedback, preferences, account last in one FK transaction) -> provider -> copies -> recipients -> audit -> backups. Mock deletion per mutable scope is exact-subject with read-back of zero rows, including provider-only case. A missing row is evidence of fixture absence only, not an external provider receipt. Recipient mock removal is not an actual notification/acknowledgement; backups are not physically erased. Audit/backups remain immutable; existing residual records are accepted only with approved explicit scope, categorical basis code, evidence ref, future review timestamp and verified fixture restricted flag; final state distinguishes restricted residual from no observed fixture rows. Restricted flag is not an implemented external access barrier or legal justification. Unexplained or expired exception, unknown result, resurrected record, changed case or missing scope receipt blocks finalization. No bulk deletion, no trigger bypass, no arbitrary SQL endpoint.

### Existing audit compatibility and proposed migration gate

C29 loads the actual pinned three beta migration SQL files into isolated SQLite, creates synthetic audit actor and entitlement references, removes entitlement/lifecycle children inside a transaction, confirms account removal still fails on immutable audit actor FK, then rolls back. Audit update/delete triggers remain active and cumulative enrollment remains unchanged. Real schema also has audit target semantic references (including feedback IDs) and free-text/JSON fields plus actor/target references in other tables. PDQ-03C **does not** change the real schema or promise that case-scoped mock deletion can be directly ported to D1.

Proposed next design acceptance for actual audit migration: (1) inventory typed actor/target including semantic/reference/free-text links, store and purpose/retention policy; (2) approve legally necessary restricted residual and protected mapping, independent evidence/receipt policy; (3) create additive parallel audit/event schema with opaque refs and structured categorical reason, separate restricted mapping, no retroactive anonymization assertion; (4) dry-run scoped transformation against synthetic old schema, verify row counts, link resolution, new and old audit integrity and unrelated records; (5) qualify cutover, rollback/quarantine, retention and restore reconciliation; (6) only after owner/change-control approval, use bounded reviewed migration. No trigger removal, schema cutover, blanket audit exception or deletion of another subject in this phase. Existing audit blocker remains open for real erasure.

## Executed qualification

[public-beta-privacy-rights.test.mjs](../tests/public-beta-privacy-rights.test.mjs) — 32 new tests, all PASS, synthetic data except C29 loads actual schema with synthetic rows. All error/fault hooks local and synchronous.

| Test | Result / acceptance |
|---|---|
| C01 | PASS — synthetic environment, schema and authority pairing only |
| C02 | PASS — operator role, exact scope and simulated fresh proof |
| C03 | PASS — issuer/subject/account/environment, owner, unknown denied |
| C04 | PASS — unsupported/stale decision, separate portability eligibility |
| C05 | PASS — exact-case reconciled barrier and generation |
| C06 | PASS — preview no effect, unique command/case plan |
| C07 | PASS — scope ordering and incomplete verification blocked |
| C08 | PASS — child-first scoped erasure, restricted residual, unrelated account unchanged |
| C09 | PASS — immutable unapproved audit blocks completion |
| C10 | PASS — malformed/expired or unrestricted residual denied |
| C11 | PASS — local FK transaction rollback and retry after injected failure |
| C12 | PASS — provider before/after effect mock failures, read-back retry |
| C13 | PASS — provider-only fixture with no beta account |
| C14 | PASS — current plan/fence rechecked on retry |
| C15 | PASS — immutable receipts and resurrection blocks final verification |
| C16 | PASS — encrypted exact-subject access package, one-time retrieval, no raw secret |
| C17 | PASS — narrower portability projection |
| C18 | PASS — expiry equality and revoked approval block delivery |
| C19 | PASS — AES-GCM tamper/wrong key rejected without consumption |
| C20 | PASS — bounded label correction, original subject/account unchanged |
| C21 | PASS — partial correction and old-value conflict remain incomplete |
| C22 | PASS — actual local PDQ-03B fence status through fixture adapter |
| C23 | PASS — lost receipt after mutation, reconcile before retry |
| C24 | PASS — conflicting account mapping prevents mutation |
| C25 | PASS — no residual fixture rows yields verified effects, not case closure |
| C26 | PASS — each mutable scope simulated lost outcome and read-back recovery |
| C27 | PASS — changed receipt read-back blocks replay, no blind re-erasure |
| C28 | PASS — lost export step outcome, original envelope retained |
| C29 | PASS — actual legacy SQL, immutable audit FK blocker, rollback, cap unchanged |
| C30 | PASS — actual local PDQ-03A case status through trusted fixture adapter |
| C31 | PASS — unexpected fixture data blocked pending export review |
| C32 | PASS — pre-effect cancellation or stale operator assertion blocks effect |

**Final combined local regression: 124/124 PASS, 0 failed, 0 skipped** (92 prior + 32 new). Node v24.24.0, retained previous PDQ-03B working source and dependencies, not full checkout; previous 27 files verified normalized against earlier baseline in PDQ-03B, both newly added PDQ-03B code/test blobs checked exact against this pinned baseline. Two local Chromium scenarios rerun. Initial new-suite run caught a shadowed fixture helper name in C22; corrected test harness, reran full suite. No live access or changes.

```sh
NW_CHROMIUM_PATH=/tmp/chromium node --test tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-privacy-qualification.test.mjs tests/public-beta-privacy-design.test.mjs tests/public-beta-privacy-case-register.test.mjs tests/public-beta-privacy-fence.test.mjs tests/public-beta-privacy-rights.test.mjs
```

## Traceability and disposition

Partial local candidate evidence for DL-01/02 (NFR-004, AUTH-009; C01–07, C16–22, C30–32), DL-04 (NFR-004/005; C08–15, C23–27, C29), DL-06 (NFR-008; C09, C15, C29), DL-08 (NFR-013/014; C15 characterization only); no URS closure, legal compliance or real erasure sign-off. Real audit migration, provider APIs/credentials, independent trusted journal and actual delivery/notification, case-scope atomicity, distributed execution/concurrency, retention/backup disposal and restore reconciliation remain open. PDQ-03D proposed next local increment: retention/consent receipt jobs, independent journal/watermark and recovery contracts, provider adapter mocks and controlled restore qualification design; real isolated staging drill only by separate authorization. D05/D06/D09 OPEN; D10 release not granted. RCA-05 / Gate C3 / Public Beta HOLD. No Auth0, staging, production, Cloudflare or application runtime changes.
