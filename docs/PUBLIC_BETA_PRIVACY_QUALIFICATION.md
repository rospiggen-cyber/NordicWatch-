# NordicWatch — PDQ-01 Privacy & Data Governance Qualification

**NW-PDQ-PB-001 v0.1 · 2027-01-01 · Draft for owner review · Local qualification only**

## 1. Scope, baseline and decision

Input: NW-URS-PB-001 v0.1, [RTM gap assessment](PUBLIC_BETA_RTM_GAP_ASSESSMENT.md), [RTM](PUBLIC_BETA_RTM_v0.1.tsv), [owner decision register](PUBLIC_BETA_OWNER_REVIEW.md), [SAT runbook](PUBLIC_BETA_STAGING_RUNBOOK.md), [Phase 3F](PUBLIC_BETA_PHASE3F.md). Reviewed repository text at commit `c6a7878a5c643e41ef2a3da92e7600423719ddff` (development branch). Reviewed the access, analytics and feedback SQL migrations, separate identity migration, gateway, identity, store, analytics, feedback, admin, evaluation, pages, private-app runtime and staging templates. Test inputs are synthetic only. Provider/edge data categories below include previously observed staging behavior and unverified items to inspect; no new live access or deployment.

**PDQ-01 local control tests PASS within scope; overall privacy/data-governance qualification HOLD.** NW-NFR-001 and NW-NFR-004 remain unimplemented to acceptance. NW-NFR-002/005 and NW-AUTH-009 remain partial. No P0 release acceptance or legal compliance certification. RCA-05 and C3 HOLD are independent and unchanged. No live flags, accounts, provider settings, retention, migrations or application runtime code changed.

## 2. Regulatory design inputs (not an opinion on lawful basis)

Use GDPR Articles 5–6 (purpose, minimization, storage, lawful basis), 12–22 (transparency/rights), 25 (privacy by design/default), 28 (processors), 30 (processing records), 32–35 (security/incident and DPIA screening), and Chapter V (transfers). Determine applicability to each purpose with the controller; do not assume public availability of source data removes privacy obligations. Rights requests generally require a response within one month under Article 12(3), with a permitted extension in specified circumstances and timely notice. Erasure, portability and other rights are subject to their specific conditions/exceptions.

Official sources reviewed on 2027-01-01:
- [EU GDPR official text](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)
- [IMY: Rättslig grund](https://www.imy.se/verksamhet/dataskydd/det-har-galler-enligt-gdpr/rattslig-grund/)
- [PTS: Kakor](https://www.pts.se/internet-och-telefoni/kakor-cookies/)

For terminal storage/access, assess necessity separately from GDPR lawful basis; PTS guidance calls for active, withdrawable consent for non-necessary cookies. Server-side product analytics also need a documented basis; no claim that cookie-free means GDPR-free. Owner must confirm actual controller identity, vendors, contractual/transfer arrangements, legal grounds, retention and notice before public signup. Assess whether a DPIA or additional professional review is needed, including separately for source-derived personal data.

## 3. Processing inventory and data flow (draft Article 30-style record)

Subject categories: prospective/verified beta users, test identities, privileged operators, feedback respondents, and persons potentially identifiable in third-party source material (separate source-processing track). Purpose codes below are proposed; lawful bases are candidates, not approvals. Data from a pseudonymous subject may still be linked to an account.

| ID / purpose | Store / recipient and data | Implemented control / evidence | Candidate basis and open decision |
|---|---|---|---|
| P01 edge access (staging) | Cloudflare Access: owner email, PIN flow, browser/session, IP/request metadata and logs where configured; email delivery service | Prior owner-only staging Access; exact vendor logs/cookies and retention not newly reviewed | Security/legitimate interest candidate; LIA, operator scope, processor/location |
| P02 authentication/verification | Auth0 and actual email delivery route: email, provider subject, OTP challenge, verified flag, TOTP enrollment and evidence for owner; provider/device/IP/UA/log data | Passwordless EU staging tenant observed in earlier qualification; no local OTP seed/password storage | Necessary service delivery candidate; security purpose separately assessed; verify sender, subprocessors, region/transfers, recovery and retention |
| P03 authorization transaction | Identity D1 `auth_flows`: browser hash, state, PKCE verifier, nonce, expiry; OAuth code in transit | `identity.mjs`: consume once, expiry 10 min, no-store; auth request purge; separate scheduled handler; verifier/state sensitive | Necessary authentication; confirm log masking, actual schedule and retention |
| P04 application session | Identity D1 `identity_sessions`: token hash, issuer/subject, email, MFA boolean, expiry; browser opaque cookie | Signed claim validation, rotation, logout current session, max 30 min/token expiry; no retained OAuth tokens. Identity session can exist even if no product account | Necessary service delivery/security; determine session policy, all-session revocation and provider logout |
| P05 account and entitlement | Beta D1 `accounts`, `entitlements`: account id, issuer/subject, email, role/type/status, dates, version, actor/reason | Unique subject/email; verified activation, role guard, own-account response; trial 336h | Contract necessity for requested free service where applicable; restrictions/retention after expiry separately justified |
| P06 essential lifecycle | Beta D1 `lifecycle_events`, `beta_settings`: account/event ids, timestamps, cap, enrolled counter, operator/reason | Atomic grant and registration; cap default closed; counts cumulative | Necessary administration; define no-repeat policy after erasure, without indefinite identifiers |
| P07 essential login/denial measurement | `account_login_events`, `account_denials`: account id, random event id, time/day, environment, limited denial category | Separate account metrics flag, dedupe, denial debounce; currently closed per recorded staging baseline | Separate service measurement/security purposes, distinguish necessary operation vs optional analytics; lawful basis review |
| P08 admin accountability | `admin_audit`: actor/target id, action, previous/new value, reason, timestamp | App-level immutable triggers, owner authorization; free-text reason may contain personal data | Security/accountability legitimate interest candidate or applicable obligation; LIA/retention and controlled redaction design |
| P09 optional product preference | `analytics_preferences`: account id, pseudonymous subject id, boolean, policy version, enabled_since/updated_at | Opt-in only, current policy required, withdrawal deletes optional event/session data; preference row remains, latest state only | Consent candidate for optional analytics; record/version proof, language and retention needed |
| P10 optional product events | `analytics_events`, `analytics_sessions`: pseudonymous subject/event/session ids, allowlisted feature, server time, environment, schema_version, last_at | Strict payload, dedupe, 30/min limiter, inactivity window, disabled by default; no detailed targets/coordinates in schema | Optional consent; raw retention and pseudonym lifecycle not implemented |
| P11 analytics health | `analytics_health`: stream/environment, last success/failure timestamps | No direct account identifier in table; operational timestamps | Operations; assess linkability in conjunction with other logs |
| P12 feedback/surveys | `beta_feedback`, `beta_surveys`: account link, category/optional coarse feature, bounded comments, status, timestamps, actor, survey ratings/disposition | Voluntary; warnings, validation, no file attachments, owner MFA/triage. Free text can still contain sensitive information | Product improvement/feedback purpose, basis to decide separately; text triage, redaction and deletion workflow |
| P13 reports and exports | Owner browser/disk: admin account CSV (id/email/role/status/dates); aggregate KPIs/theme CSV; feedback list with authorized email/text | Owner guard, export audit and CSV formula handling; themes aggregate, not raw text | Owner use only; export inventory, secure storage, access, deletion, small-cell suppression/reidentification review |
| P14 technical logs / support | Cloudflare/Workers/D1/Access, Auth0, mail/support, restricted tickets: request metadata, IP/UA, provider logs and errors if configured; admin search query can contain email | Code avoids raw OAuth token persistence; app has no explicit access-log policy. Actual provider/edge log capture, support retention and redaction not verified | Security/support legitimate interest candidate; inventory actual fields, redact callback URLs/OTP/cookies/query values, limited access |
| P15 backups and disaster recovery | D1 snapshots/Time Travel or other provider backup, exported copies, provider own recovery | Prior controlled migration preserved isolated originals; not proof of backup TTL, erasure or restore drill | Recovery/security purpose; provider-specific TTL, restore deletion/revocation reconciliation |
| P16 source material | Approved external feeds, observation/analysis, including potentially identifiable individuals; any upstream data-provider request logs | Protected data routes feature-flagged; existing source inventory and licences not cleared; no assumption of anonymization | Separate purpose/basis/licensing/Article 14/DPIA assessment; no unapproved source enablement |

Data path: browser → staging Access (staging only) → Gateway → hosted Auth0 and email delivery → private Identity Worker/identity D1 → Gateway verification → beta D1 account/entitlement → approved private product routes. Optional analytics and feedback are separate destinations behind explicit flags. Owner admin/export is a distinct restricted path. Vendor logging, third-party access and backup replication are cross-cutting stores, not erased merely by deleting one D1 row. On login the gateway passes browser cookie header to the private identity binding; review whether forwarding only NordicWatch cookies is feasible. Admin list/search filter `q` can carry email in URL; verify provider log/query redaction and consider minimizing query exposure. No actual support/processor correspondence or account data embedded in this document.

### Terminal storage / cookie register

| Item | Purpose | Duration / storage | Disposition |
|---|---|---|---|
| `__Host-nw_flow` | Bind authorization transaction | 10 min, Secure/HttpOnly/SameSite=Lax, Path=/; DB hash | Candidate necessary; confirm actual browser |
| `__Host-nw_session` | Current app session | Max 30 min, shorter ID token expiry; same attributes, DB hash | Candidate necessary; confirm actual browser/live revocation |
| Auth0 Universal Login/SSO | Provider session and hosted authentication | Provider-dependent | Inspect actual cookie inventory, necessity and lifetime; trusted browser MFA OFF per previous observations |
| Cloudflare Access | Staging edge session | Provider-dependent, prior approved 6h edge session | Inspect actual cookies and necessity; staging not public signup |
| Private runtime | In-memory account storage and lifecycle sync; event identifiers generated on opted-in views | Source uses in-memory store, no claim of complete old PWA browser inventory | Test storage, network and older service worker/cache; optional non-essential access requires approved consent |

No advertising, device fingerprint or precise target tracking is intended by the beta analytics schema. This statement does not characterize all provider/legacy/source logs. Do not claim no cookies or fully anonymous analytics.

## 4. Retention and deletion matrix — proposals, not policy

Times are URS/owner-review proposals except where noted. Application access lifetime is not the same as physical deletion time. “None” = no approved automated job identified; do not enable new collection until actual coverage and schedule are agreed.

| Store / data | Proposed retention / trigger | Current code and deletion gap | Closure evidence |
|---|---|---|---|
| Unverified/provider-only identities | 7 days from last unverified signup attempt, subject to security review | No application product account until verified/eligible; Auth0 identity deletion not integrated | Verify actual provider records, exact cutoff, no existing verified-user deletion |
| Auth flows | 10 min access; purge on next auth entry and proposed scheduled sweep | Code consumes/cleans expired rows, scheduled handler; template cron commented | Verify actual cron, expiry lag, logs/backups |
| Identity sessions | Up to 30 min/token expiry; delete at expiry/logout current session | Expiry enforcement and purge; no global per-subject revoke orchestration | Actual scheduler, identity-provider logout, all-session revocation and backup |
| Verified accounts, entitlements, lifecycle | Review expired non-returning accounts after 90 days; delete/anonymize unless documented exception | Referential dependencies; direct deletion fails; no rights workflow | Transactional deletion/rectification plus provider, exports/backups; define no-repeat policy without perpetual identity |
| Essential login/denial events | Initial 90 days, purpose-specific approval | No automatic retention | Cutoff and isolation, essential metrics vs security purposes |
| Admin audit, settings/operator/reason | Initial 90 days, separately assessed legal/security exceptions | Immutable triggers block update/delete; no governed expiry | Approved immutable-in-period / controlled archival/purge design; minimize reasons and linkability |
| Optional raw analytics | 90 days from event, earlier withdrawal; sessions from last_at, preference/evidence schedule to decide | Withdrawal clears current subject events/session; no age purge. Policy-version mismatch stops collection but old rows can remain until update/withdrawal | Raw cutoff, retained preference proof and stale-policy cleanup, restore/replay |
| Aggregates | 12 months only if demonstrably anonymous | Counts may identify small cohorts; no anonymization threshold or job | Assessment, suppression/aggregation and release control |
| Feedback and surveys | 6 months (proposal; owner must choose calendar vs 180 days and trigger) | Staging purge supports 30–365 whole days, strict older-than cutoffs; production disabled by design; no approved job | Test exact cutoff, schedule, legal holds and foreign references; approved production design |
| Provider/edge/mail/support logs | To be verified and approved per purpose/vendor; suggested evaluate 90-day upper bound, not assumed | Actual plan/location/retention and logs not inventoried | Vendor evidence incl. deletion/request support, credentials/log minimization |
| Exports and request records | Proposed controlled workspace and defined expiry tied to case/purpose; owner decision | No inventory/deletion process, audit does not track file copies | Access and copy register, safe transfer, disposal, retention evidence |
| Backups | Approved provider-specific expiry, RPO/RTO and exception handling to be set | No verified TTL or deletion-reconciliation restore | Document limitations; on restore replay deletions/revocations before service reopens |

Retention decisions must cover all environments, including operator data and synthetic identities. Avoid using real personal data in testing. No deletion of production or staging data authorized by this protocol.

## 5. Draft user-facing copy — NOT FOR PUBLICATION

### Privacy Notice (draft English, v0.1; placeholders require review)

**Who is responsible?** NordicWatch is operated by [verified full legal entity and registration details], [postal address], [privacy contact and support contact]. [Effective date / version]. This draft is not an approved notice.

**What we process and why.** If you request an account, we process your email address and authentication/verification information to provide sign-in and administer your 14-day trial. We maintain entitlement and necessary security records. Our authentication and hosting providers process data to operate the service; [confirmed provider names, roles, recipients, locations, transfers and safeguards]. We use [approved basis per purpose and legitimate interests where applicable]. Required account information is necessary to provide authenticated access; without it we cannot activate a trial.

**Optional product analytics.** If enabled for the beta and you choose to allow it, we measure coarse feature usage and sessions, not your detailed target selections, coordinates or search content as product analytics events. Choosing not to allow optional analytics does not affect access. You can withdraw through your account preferences while the preference is available; [approved manual alternative, retention and deletion limits]. Current application withdrawal deletes linked optional event and session rows; other records have separate purposes and retention. Necessary login/session technologies and other [verified storage list] are explained in the cookie information.

**Feedback.** Feedback and surveys are voluntary, associated with your account where needed to handle your response; do not include classified, operationally sensitive, confidential or personal information. [Approved purpose, basis, retention and recipients.] No payment data are required for the trial. No optional marketing emails under the proposed beta scope.

**Retention.** [Insert confirmed durations or criteria for accounts, logs, optional events/preferences, feedback, copies and backups. Do not advertise draft numbers as implemented.]

**Your rights.** Depending on the applicable conditions, you can request access, correction, erasure, restriction or portability, object to processing, and withdraw consent without affecting prior lawful processing. Contact [verified privacy address]; we may request proportionate identity verification. You may complain to the relevant supervisory authority, including IMY in Sweden. [Confirm automated decision information, if applicable; explain entitlement rules and owner contact.]

### Beta Terms (draft English, v0.1; separate from optional analytics consent)

NordicWatch is an analytical aid using open-source signals for Nordic–Baltic situational awareness. It is not authoritative intelligence or a substitute for official warnings. Coverage, freshness and confidence can vary; verify information independently, especially for safety-critical decisions. Eligibility and approved features are defined by the beta scope. Your free trial begins upon successful verified account activation and lasts 14 consecutive days (336 hours); no payment details, automatic charges or automatic paid conversion. Access to protected features ends at expiry unless the owner explicitly extends it. The operator may pause enrollment, restrict or suspend access for service/security reasons under [approved fair acceptable-use terms and contact/review procedure]. Do not attempt unauthorized access, misuse the platform or redistribute third-party content contrary to its terms. [Confirm source rights, permitted use, jurisdiction, applicable consumer terms, termination, support, availability and limitations with owner/legal review; no blanket waiver of statutory rights.] The Privacy Notice is separate; optional analytics is not a condition of trial access.

Publication prerequisite: resolve all placeholders, review the actual controller/provider terms, link both documents before registration/sign-in as applicable, test accessibility and store effective version/notice presentation and terms acceptance separately from voluntary analytics consent. Re-review at each material change. Existing landing page is not an approved privacy notice or terms acceptance flow.

## 6. Data subject rights / controlled disposal protocol (design only)

1. Receive request at approved contact in restricted case register; record date, scope, due date, responsible reviewer, verification and outcome, with minimum case information. No OTP/password/TOTP requests or copies of unnecessary IDs. Verify using an appropriate authenticated channel, or proportionate additional verification; no relying solely on caller-supplied email or query parameter. Support provider-only identities and expired users.
2. Discover data against exact issuer+subject/account_id using authorized scoped lookup across provider, identity DB, beta DB, analytics mapping, feedback, exports, support and backups. Confirm whether matching records from other persons must be excluded/redacted. Record no-match and exception decisions without disclosing whether unrelated users exist.
3. For access/export, prepare a secure, bounded subject-specific package (machine-readable where applicable); distinguish it from owner operational CSV; redact other subjects, keys/tokens/security secrets. Verify via test second identity and secure delivery; log minimum case evidence.
4. Correction: authoritative provider email verification/change and account mapping must be reviewed together (unique email constraint, exact subject association; do not link by email alone); update data consistently; no unreviewed privilege/entitlement transfer. Document restriction or objection handling and stop relevant optional processing as applicable.
5. For erasure, evaluate the request/retention exceptions; prevent new ingestion and revoke relevant active sessions/grants first under approved orchestration, then remove allowed downstream dependent data, preference mapping, account records and provider identity as appropriate. Preserve only documented legally justified minimal records with access controls; no blanket immutable-audit exception, no raw identifiers indefinitely to enforce one-trial. Privacy-respecting anti-abuse/re-enrollment policy requires separate approval. Make the job idempotent and resilient across stores; partial failure remains open and access remains closed. For an owner account, separate authorized continuity/recovery procedure is essential; never delete the sole owner as an ad hoc test.
6. Track copies, exports, mail and processor disposal; document backup expiry or provider limitations and maintain minimized approved suppression/reconciliation records so restoration does not resurrect erased data or revoked access. Do not claim physical erasure from provider backups without evidence.
7. Record completion, exceptions and communication within applicable deadlines. For an incident/suspected leak follow separate incident triage and statutory assessment; no public disclosure of subject details.

No implementation or ad hoc SQL deletes authorized. Schema changes must reconcile foreign keys and immutable audit design with retention, and be qualified in a separate synthetic-only environment before live use.

## 7. Executed local evidence

New test file: [public-beta-privacy-qualification.test.mjs](../tests/public-beta-privacy-qualification.test.mjs). Node v24.24.0, in-process SQLite with foreign keys on, synthetic accounts/identity, actual analytics/feedback/identity functions; provider and browser suites use synthetic IdP and retained local dependency installation (oauth4webapi 3.8.9, playwright-core 1.66.1 matching pinned lock versions), Chromium at local packaged path. Fresh source text snapshot of 23 files fetched from pinned commit (connector text, terminal newline normalized), no full repository checkout; no live provider/service calls.

| Test | Result | Observation / limitation |
|---|---|---|
| PDQ-01A | PASS | Withdrawal works while collection disabled; one subject cleaned without touching other subject or essential login/lifecycle/grant; re-enabled collection still requires opt-in. |
| PDQ-01B | PASS (characterization) | Policy mismatch blocks new collection, rejects stale consent version; previous raw events remain until preference change/withdrawal; re-consent with new version deletes old optional rows. Not an age-based purge. |
| PDQ-01C | PASS | Staging feedback/survey cutoff strictly older-than, equal/new rows preserved, other environment preserved, invalid/disabled settings no-op, idempotent rerun. Not an actual cron or approved production policy. |
| PDQ-01D | PASS (gap confirmed) | Direct account deletion blocked by referential dependencies; immutable audit rejects deletes and updates; records unchanged. This **does not** qualify the right to erasure. |
| PDQ-01E | PASS | Identity scheduled function deletes flow/session rows at or before expiry, preserves later rows; actual deployed schedule unverified. |

Existing analytics, feedback and identity regression suites exercised with the new tests. Final combined run result: **44/44 PASS, 0 failures, 0 skipped (5 new PDQ + 39 existing)**. Includes two local Chromium browser scenarios (owner console and feedback forms/triage); no new live browser qualification. Commands:
```sh
NW_CHROMIUM_PATH=/tmp/chromium node --test tests/public-beta-analytics.test.mjs tests/public-beta-feedback.test.mjs tests/public-beta-identity.test.mjs tests/public-beta-privacy-qualification.test.mjs
```
No aggregation with previous RQ/historical runs. Characterization PASS means observed expected current behavior, even if it confirms a requirement gap. No production code change.

## 8. Qualification protocol / RTM overlay

| Protocol ID | URS trace | Expected acceptance / required retained evidence | Status |
|---|---|---|---|
| PDQ-02A | NFR-001/002, AUTH-001 | Signed controller/data map, purpose bases, provider agreements/transfer review, notice/terms versions and pre-registration presentation/acceptance separated from analytics | HOLD – draft only |
| PDQ-02B | NFR-003, AN-002/008 | Inspect actual browser storage, cookies, network incl. legacy/edge; refuse/withdraw easily; no preconsent optional events; no access effect | Local partial (PDQ-01A/B, prior regressions); live HOLD |
| PDQ-02C | NFR-005, FB-005, AN-001/009, NFR-008 | Approved per-store schedule tested before/at/after cutoff; no cross-environment/subject purge; monitor actual jobs, errors, retries and audit minimization | Local partial (PDQ-01C/E); live/implementation HOLD |
| PDQ-02D | AUTH-009, NFR-004 | Authorized own-subject export/access/correction vs second subject, provider and stores reconciled, secure response and case records, no credential leakage | NOT IMPLEMENTED to acceptance |
| PDQ-02E | AUTH-009, NFR-004/005/008/013 | Synthetic erasure including provider/sessions/optional data/feedback/dependencies/exports; documented exceptions; restore no resurrection; idempotent/partial failure tests | Gap confirmed (PDQ-01D); NOT IMPLEMENTED to acceptance |
| PDQ-02F | AN-006/008, ADMIN-007, FB-003/007, NFR-006 | Test user exclusion, coarse payload only, minimized CSV and small-cell controls; no raw identifiers in aggregate, actual logs and export handling reviewed | Local partial, actual policy/controls HOLD |
| PDQ-02G | NFR-006/007/012/013/014, AUTH-006/010 | Provider/edge logs, key/access separation, incident/restore and retention evidence; no credentials in logs or restored revoked sessions | HOLD; prior targeted evidence only |
| PDQ-02H | NFR-009, TRIAL-008/009, NFR-002 | Source-by-source privacy/licence assessment, upstream logs and onward distribution; separate data map and DPIA screening | HOLD; source qualification separate |

Each later execution needs exact tested commit/environment/flags, synthetic identity tag, expected and actual outcomes, UTC timestamp, sanitized evidence, deviations and reviewer/owner approval. No real user access, erasure, purge or enabled analytics/feedback solely to produce evidence.

## 9. Proposed gaps and decisions

| ID | Proposed risk | Closure / owner decision |
|---|---|---|
| PDG-01 | High | Confirm controller identity/contact, processing bases, vendors/roles/contracts/actual transfers, DPIA screening (D05). Approve notice/terms only after placeholders resolved. |
| PDG-02 | High | Implement rights workflow and cross-store disposal (D05/D06); audit/key dependencies, provider identities, correct subject mapping, backup reconciliation. |
| PDG-03 | High | Approve complete retention matrix and design controlled purge for raw analytics, login/denial events, preferences, audit and accounts; no enablement until qualified. |
| PDG-04 | High | Provider/edge/log/mail/support inventory, access and actual retention; callback/query redaction; export register, small-cohort handling. |
| PDG-05 | Medium–High | Privacy by default: live cookie/storage/legacy review; notice & terms version capture; consent evidence history, stale-policy cleanup and accessible withdrawal. |
| PDG-06 | High | Restore drill and legally justified exception management; source-processing/licence inventory remains separately open. |

Risk ratings are proposed, not formal findings of a breach. Existing owner decisions D05/D06 remain OPEN; D09 communications remains OPEN; D10 release NOT GRANTED. Proposed next step: **PDQ-02 design review**, finalize the data governance decisions and draft technical remediation, then independent local qualification on synthetic data. Auth0 RCA can run in parallel; active live owner access is only needed for controlled live qualification, not policy preparation.

**Release disposition: HOLD.** No update of original URS/RTM dispositions, no change of staging or public registration.
