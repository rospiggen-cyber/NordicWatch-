# NordicWatch — PDQ-03B Privacy Fence, Session Revocation & Anti-Regrant Controls

**NW-PDQ-PB-003B v0.1 | 2027-01-02 | Local synthetic candidate | NOT DEPLOYABLE**

Baseline: `84be1a2990b6081fa6e81358bc092c6cb113e9b0`. Inputs: [PDQ-02](PUBLIC_BETA_PRIVACY_LIFECYCLE_DESIGN.md), [PDQ-03A](PUBLIC_BETA_PRIVACY_CASE_REGISTER.md), [RCA-05](PUBLIC_BETA_C3_RCA05_PROVIDER_FINDINGS.md). Scope: exact-subject, explicit full-processing barrier following reviewed restriction/erasure approval. Not automatic suspension on case intake, consent withdrawal or arbitrary objection. No live database, production migration, rights executor, provider API, scheduler or worker binding. No release authorization.

## Implementation candidate

[privacy-fence.mjs](../tools/privacy-candidate/privacy-fence.mjs) contains isolated synthetic-only DDL and synchronous Node SQLite control-plane prototype. Two separate SQLite databases: `fence_meta`, `fence_authority`, `fence_commands` (authoritative intent and generation); `fence_local_meta`, `fence_local`, `fence_sessions`, `fence_work` (local mirror, synthetic sessions and queued-work markers). Explicit initialization only, rejects unrelated schemas, wrong environment/authority ID. Fixed synthetic issuer, opaque UUID subject and account, exact scope and trusted fixture principal. Provider-only account ID null is distinct, no email linking. Seeded entitlement is a fixture, not real entitlement evaluation. Owner-target fence requires separate manual review; no ordinary owner-target execution.

1. Match the exact subject/environment/issuer/account and verified owner operator scope and fixture fresh MFA assertion. Require APPROVED version, ERASURE or RESTRICTION and explicit FULL_PROCESSING_FENCE decision. PDQ-03A test B18 uses an actual case status read with a synthetic trusted target/scope adapter; the register does not yet authenticate scope binding or atomically lock the approval against cancellation in another store. No real approval integration or TOTP evidence.
2. Within an authority transaction, install case-bound monotonic generation, append keyed-by-command receipt, commit intent. Repeated same authorized command reconciles; conflicts reject; no automatic lift, including subsequent cancellation. No real independent signed/anchored journal: command rows have append-only update/delete triggers but no cryptographic integrity or external checkpoint here. Authority DB trust, lifecycle/key protection and reconciliation with PDQ-03A journal remain design work.
3. Reconcile local mirror and revoke every synthetic session for that exact subject in a local transaction. Failure leaves authoritative barrier active; retry by original authorized command. No data erasure or provider revocation. A failed intent transaction does not commit the barrier; no irreversible local work has happened. If outcome is uncertain, reconcile before further processing.
4. Protected operation, session issuance after simulated provider callback, activation and queued-work recheck acquire authority lock first and require local generation and matching active state. No authorization caching. Local work writes and gate happen under lock; unavailable authority or lock contention denies/throws, not an HTTP API. Local session expires at equality; rejects time before issuance; no trusted distributed clock policy. Modeled operations write only work markers, not real reads/exports/product/feedback data. No synchronous caller-supplied effect or external network action in the critical section.
5. No new provisioning or regrant interface. Unknown identity denied; existing entitlement may be observed, never reinstated; cumulative cap fixture stays unchanged. Provider subject replacement cannot be linked by email; no permanent suppression retention policy implemented. A local pre-fence snapshot cannot bypass intact authority; retry re-fences restored local copy. This is not a full restore drill: unrelated old sessions in that snapshot may still work in this model; real recovery must quarantine all stores and revoke all restored sessions before reopening. Authority rewind/tamper/missing journal is not independently detectable; do not claim independent restore readiness.

The local serialization uses SQLite BEGIN IMMEDIATE (see [SQLite transaction documentation](https://www.sqlite.org/lang_transaction.html)). It tests contention on a real second local connection, not distributed Cloudflare D1 transaction or race semantics. A local commit and authority commit are not a distributed atomic transaction; side effects already committed or transmitted cannot be recalled. No actual provider or cross-store consistency guarantee. Locking a global authority for every operation is intentionally conservative and not a production scalability proposal.

## Integration coverage map (review of pinned runtime; no code modifications)

| Existing boundary | Required future integration proof |
|---|---|
| Identity private `/session`, `/auth/callback`; Gateway callback and `/beta/activate` | exact verified provider subject, current generation, provider-only pending flows; check before session issue plus every protected consumption; activation transaction and cap invariant |
| `/beta/account`, welcome, product data, assets, tiles | gate before fetching; verify cache, in-flight drain and private binding paths; cannot recall sent bytes |
| Preferences, analytics view, feedback/survey and login/denial background writes | gate per purpose; recheck in actual write transaction and queued tasks; withdrawal generally preserves access |
| Admin target changes, classification, feedback and CSV exports | validate operator as well as each affected target and authorized purpose; no account reinstatement or broad export around fence |
| Scheduled retention, restore, recipients/copies and providers | scoped exception handling, approved retention, independent authority integrity and recovery checkpoint, verified receipts, full quarantine/replay |

No existing gateway/identity route enforces this prototype; admin actor vs target checks, response and export commit, actual parallel requests, distributed lock/epoch design, local/session store separation, provider sessions and recovery require future integration qualification. No provider-specific assertion is made.

## Local qualification evidence

[public-beta-privacy-fence.test.mjs](../tests/public-beta-privacy-fence.test.mjs), Node v24.24.0, synthetic fixture data. All 21 new tests PASS.

| Test | Acceptance / result |
|---|---|
| B01 | isolated schema, wrong environment and database denied — PASS |
| B02 | generation advance and exact-subject multi-session revocation; unrelated subject unchanged — PASS |
| B03 | invalid state/version/scope/type approval denied — PASS |
| B04 | issuer/subject/account/environment mismatch and missing identity denied — PASS |
| B05 | operator role, scope, synthetic MFA freshness, retry authorization — PASS |
| B06 | privileged target safeguard — PASS |
| B07 | provider-only identity, no entitlement/new signup — PASS |
| B08 | old session, modeled callback, all modeled operation kinds, activation denied after fence — PASS |
| B09 | queued generation and cross-subject work check — PASS |
| B10 | local barrier failure after durable intent, fail closed, retry — PASS |
| B11 | authority unavailable, no new work/session writes — PASS |
| B12 | intent journal failure rolls back generation, no local change — PASS |
| B13 | command conflict, idempotency, append-only trigger and cap — PASS |
| B14 | session exact target and expiry boundary — PASS |
| B15 | actual two-connection SQLite lock contention and ordered post-fence denial — PASS |
| B16 | restored local pre-fence copy denied for fenced subject, retry reconciles with current authority — PASS |
| B17 | stale/missing local mirror denied — PASS |
| B18 | actual PDQ-03A approval read with explicitly synthetic target/scope mapping — PASS |
| B19 | local session-delete fault rolls back mirror update, authority remains fenced — PASS |
| B20 | cancelled case cannot lift committed fence; unknown subject does not inherit grant — PASS |
| B21 | invalid clock and pre-issuance session time denied — PASS |

**Final combined regression: 92/92 PASS, 0 failed, 0 skipped** (71 prior + 21 new). Retained local source and test dependencies, not full checkout; all 27 retained source/test files verified by normalized text against pinned GitHub baseline (23 differ in raw blob hash, normalized newline comparison matches all 27). Two existing browser scenarios ran using restored local @sparticuz/chromium binary. First full run failed to launch two browser tests because system Chromium executable was missing; restored existing packaged binary and reran entire suite successfully. No application changes for test environment recovery.

```sh
NW_CHROMIUM_PATH=/tmp/chromium node --test tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-privacy-qualification.test.mjs tests/public-beta-privacy-design.test.mjs tests/public-beta-privacy-case-register.test.mjs tests/public-beta-privacy-fence.test.mjs
```

## RTM and release disposition

Partial synthetic evidence for DL-01 (AUTH-008/009, ADMIN-001, NFR-004/007), DL-03 (AUTH-006/009, TRIAL-002/005/010, NFR-014) and DL-08 (NFR-013/014, AUTH-010, TRIAL-011/012). No URS closure, no actual D1 migration or real access-gate qualification. Independent authority/watermark, case-scope atomicity, production credential separation, recovery, purpose-specific exceptions and operational signoff remain open. PDQ-03C proposed next local increment: scoped exports/correction/deletion executor with mocks and audit-compatible design; receipt and retry controls first, no live destructive operation. Owner decisions D05/D06/D09 OPEN; D10 release not granted. RCA-05 / Gate C3 / Public Beta HOLD. No staging, production, Auth0 or Cloudflare change.
