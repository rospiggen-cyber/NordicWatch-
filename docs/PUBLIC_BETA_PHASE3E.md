# NordicWatch Phase 3E — Staging deployment & SAT: gate review

Date: 2026-12-27 · Status: HOLD (staging deployment not executed)
Baseline: codex/public-beta-phase1-access @ fe038dc49b59201c60f8a5f655485a95cc48d951
Origin: https://beta-staging.nordicwatch.eu (owner-approved, not activated)

## 1. Live inventory and negative findings

Cloudflare D1 UI listed exactly two databases: nordicwatch-beta-staging and nordicwatch-identity-staging. No other D1 database appeared. Account usage showed $0.00 billable D1 usage at inspection (not a future cost guarantee). Beta Time Travel displayed a restore window and explicitly warned that restore overwrites the current database; no restore was executed.

Read-only SELECTs were executed against each existing staging database; results:

| Evidence | Actual |
|---|---|
| Beta: d1_migrations table present | 0 |
| Beta: accounts, entitlements, lifecycle_events, admin_audit | 0 each |
| Beta: account_login_events, account_denials, analytics_preferences, analytics_sessions, analytics_events, analytics_health | 0 each |
| Beta: beta_feedback, beta_surveys | 0 each |
| Beta: matching initial closed settings row (singleton=1, signup_open=0, signup_cap=100, enrolled=0, version=0, updated_at=0, no actor/reason) | 1 |
| Identity: d1_migrations table present | 0 |
| Identity: auth_flows, identity_sessions | 0 each |

First beta inventory query using a long UNION ALL returned D1's compound SELECT limit error; reran as individual scalar subqueries in a single SELECT, which succeeded. Neither query mutates data. No user/owner account creation, database recovery, secret configuration, Worker deployment, DNS change or public signup occurred. The observed empty application rows do not establish the absence of all possible external references or a complete schema definition match.

## 2. New verification tool

`tools/verify-public-beta-migrations.mjs` generates read-only inspection SQL and independently builds expected schema in local SQLite from all four reviewed migration files. All four migration blobs matched the branch SHA at review. Tool compares exact schema definitions, ordered ledger filenames, initial row counts and closed initial beta settings. Strict comparison may reject semantically equivalent SQL formatting; investigate differences rather than relaxing the gate automatically. Tool does NOT independently authenticate provider, resource IDs, operator, dates or origin; input is operator-supplied evidence. It does not create, repair or populate any ledger.

```sh
node tools/verify-public-beta-migrations.mjs queries beta
node tools/verify-public-beta-migrations.mjs queries identity
node tools/verify-public-beta-migrations.mjs verify beta migrated /restricted/beta-evidence.json
node tools/verify-public-beta-migrations.mjs verify identity migrated /restricted/identity-evidence.json
```

Record exact provider account, isolated database UUID, change reference, UTC time and query result outside repository. For each kind, evidence object contains exactly schema (schema query rows), ledgerExists (presence result rows), ledger (ordered name rows, empty only if absent), counts (concatenate short batch count result rows), settings (beta settings query rows; null if identity/blank). In blank mode do not query nonexistent tables; use counts=[] and settings=null, ledger=[] only if absence observed. In initialized mode collect all schema/count/settings evidence; no ledger means HOLD (nonzero CLI exit regardless of exact schema match). A migrated match requires independently authenticated provider evidence and operator review; this tool never grants release. The live aggregate read-only checks in section 1 are not complete verifier inputs.

## 3. Decision and migration route

Recommended least-destructive approach: owner approves **two additional EU staging D1 databases** (migration-managed replacements, suggested names nordicwatch-beta-staging-v2 and nordicwatch-identity-staging-v2). Keep original databases untouched and unbound until explicitly reviewed; do not delete, restore or reuse their IDs. Confirm no incremental paid commitment or cross-environment references, record new IDs, prove blank schema and record initial recovery references. An alternative is owner-approved Time Travel back to a separately verified pre-migration bookmark, but it overwrites the current schema; no such action approved/executed in this phase.

Use ordinary supported Wrangler migration commands, explicit dedicated config and database UUID, with approved operator access. Apply identity 0001 and beta 0001–0003 only to independently verified blank databases, then collect ledger and schema/count evidence. Use no manual ledger entry, destructive DDL or arbitrary existing Worker token. The config generator currently assumes original database names; update it and regression-test for selected replacement names before using it. Do not mark the existing manifest attestation true. See [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) and [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

Current execution environment has no Wrangler CLI or authenticated Cloudflare deployment API connector. Dashboard Console supports SQL but that is not a verified Wrangler migration-managed deployment path. An authorized operator runner or controlled GitHub/Cloudflare build path, with restricted credentials and explicit branch gating, is still needed. Do not add a production workflow, enable default main deployment, commit secrets or grant a token without review. Previous GitHub connection verified selected repo only; no branch selector in create/deploy form.

## 4. SAT execution disposition

G0 migration proof: BLOCKED (ledger absent; owner decision needed).
G1 isolated package/config: LOCAL ONLY; actual deployment not performed.
G2 anonymous endpoint/direct-origin probes: NOT RUN.
SAT-01–10: NOT RUN against a deployed staging application; local and D1 evidence are not substitutes.
Release: NO GO. Production and public registration remain outside scope.

Nine new local tests cover blank/migrated/untracked states, SQL drift, row-count drift, unexpected ledger, missing schema, malformed evidence and changed signup setting. Full suite and config/RTM evidence in PUBLIC_BETA_PHASE3E_EVIDENCE.json. Local tests use retained workspace snapshots; the migration files specifically were hash-verified against the remote candidate. No claim that every retained source file was independently hash-verified for this run.
