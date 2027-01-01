# NordicWatch — PDQ-03A Privacy Case Register & Lifecycle State Machine

**NW-PDQ-PB-003A v0.1 | 2027-01-01 | Local synthetic candidate | NOT DEPLOYABLE**

Baseline: `be8072ef809bc0a9d17cddddcc03c41c44ecd25e`. Inputs: [PDQ-02 design](PUBLIC_BETA_PRIVACY_LIFECYCLE_DESIGN.md), [PDQ-01](PUBLIC_BETA_PRIVACY_QUALIFICATION.md), [RTM gap assessment](PUBLIC_BETA_RTM_GAP_ASSESSMENT.md). Scope: controlled receipt, verification, review and decision of a rights request only. No live database, provider calls, gateway routes, worker bindings, privacy fence, retention purge or execution of rights requests. No release authorization.

## Candidate implementation

[Node SQLite case register](../tools/privacy-candidate/case-register.mjs) accepts a synthetic-only datastore and scoped test resolvers. It rejects unrelated schemas and non-synthetic environments. Three isolated tables: privacy_candidate_meta, privacy_cases (UUID, opaque target, type, state/version, deadlines, decision actor references, policy/notice references), privacy_journal (ordered commands, evidence references, reason codes, keyed chain and case-row MAC). No names, emails, free text, credentials, provider IDs or live subject mapping accepted. Supported request types: access, portability, correction, restriction, objection, erasure, withdrawal; type receipt does not imply entitlement.

```text
RECEIVED -> VERIFIED -> REVIEW -> APPROVED (execution NOT implemented)
                              \-> DENIED -> DENIED_NOTIFIED
pre-execution cancellation -> CANCELLED (response remains pending)
```

- Intake, verifier, reviewer and OWNER_ADMIN are scoped synthetic roles. Verification, review and approval/denial enforce segregation of actors; the real operational staffing and independent owner-target review model remain undecided. Owner-target intake is possible, but routine decisions are blocked. Provider-only subjects can be represented by a fixture; actual correlation is deferred.
- Explicit initial and maximum response deadlines must be set by authorized case review using the applicable rules; no automated legal calendar calculation. One bounded extension before initial deadline, with reason and notice reference; overdue visibility; denial decision separate from notification. Cancellation is not proof of response. Reference acceptance is not notice delivery.
- Mutations require exact subject, role and state, version compare-and-set and unique command ID; same authorized retry is idempotent and changed payload conflicts. Fresh MFA assertion in tests is a fixture, not evidence from Auth0; future/missing/stale assertions fail. Real authorization, proof evaluation, case deadlines and response delivery remain unqualified.
- State and append-only journal are committed together; injected journal failures roll back. SHA-256 HMAC chain and case-row MAC detect tamper using injected synthetic key. External trusted checkpoint required on reopen; detects rollback past its prefix. In the absence of an independent recent checkpoint a consistent rewind cannot be detected by the chain alone. No actual independent durable authority, key-management, encrypted target mapping, audit expiry or restore reconciliation is provided.

## Executed qualification

[PDQ-03A test suite](../tests/public-beta-privacy-case-register.test.mjs). All local synthetic, no staging or production data.

| ID | Scope | Result |
|---|---|---|
| A01 | isolated schema / environment | PASS |
| A02 | unique case, types, deadlines, data minimization | PASS |
| A03 | valid decision path and evidence | PASS |
| A04 | scoped identity / role negatives | PASS |
| A05 | transition / segregation negatives | PASS |
| A06 | synthetic MFA freshness boundaries | PASS |
| A07 | owner safeguard / provider-only fixture | PASS |
| A08 | version CAS and idempotency | PASS |
| A09 | authorized retry only | PASS |
| A10 | bounded extension with evidence | PASS |
| A11 | denial notification and cancellation distinctions | PASS |
| A12 | clock validation | PASS |
| A13 | atomic journal rollback / retry | PASS |
| A14 | append-only / case tamper | PASS |
| A15 | journal tamper / wrong key | PASS |
| A16 | consistent rollback detection with checkpoint | PASS |
| A17 | temporary-file persistence / checkpoint | PASS |
| A18 | reject free text/unknown input; scoped history | PASS |

**Final combined run: 71/71 PASS; 0 failures, 0 skipped** (53 previous + 18 new). Node v24.24.0, local Chromium (two prior scenarios); retained PDQ-01/02 project source, not a fresh full repository checkout. Reproduction command:

```sh
NW_CHROMIUM_PATH=/tmp/chromium node --test tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-privacy-qualification.test.mjs tests/public-beta-privacy-design.test.mjs tests/public-beta-privacy-case-register.test.mjs
```

## RTM and disposition

Partial local candidate evidence for DL-01/02 (AUTH-009, NFR-004), DL-06 (NFR-008) and DL-08 (NFR-013); no closure of a URS requirement, PDG gap, production authorization or legal compliance claim. Real credentials, staffing model, notice delivery, independent journal infrastructure and retention, legal/processor approvals, deployed provider behaviors and all execution steps still require qualification. PDQ-03B is the proposed next local increment: exact-subject fence, generation and anti-regrant guards with concurrency/failure tests, after review/authorization; no automatic migration or deployment. D05/D06/D09 OPEN; D10 not granted; Gate C3 HOLD.
