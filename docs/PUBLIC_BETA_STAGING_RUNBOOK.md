# NordicWatch — Staging qualification and controlled recovery runbook
**NW-SOP-PB-001 v0.1 · 2026-12-27 · Draft for owner review**  
No live deployment authorized by this document. Staging and production are separate. Do not copy production data, secrets, bindings, or custom routes into staging. Do not invoke existing production deployment workflows manually. Do not set up a public preview of a Worker using production bindings.

## 1. Prerequisites / input record (owner/operator)
Record in restricted change ticket: approved staging hostname (separate origin never used by old PWA); Cloudflare account/environment and scoped operator access; isolated beta D1 and identity D1 resource names/IDs; separate Auth0 tenant or approved app/client, callback/logout URLs and sender; owner issuer+subject via restricted provisioning; service bindings (private app, identity, each approved feed), allowed routes, cache settings, actual private source adapters, source/licence approvals; test account IDs and cap; deployment revision and rollback target; operator and incident contact. Keep credentials in protected provider secret storage, never chat, repo, logs, screenshots or qualification evidence. A resource name containing "staging" is not sufficient evidence of isolation.

Before any release, confirm privacy notice, terms, processing purpose/retention, support contact, rights/requests and operational monitoring. Proposed public beta cap 100; use a smaller synthetic cap for staging. The owner approves actual cap and data scope. No billing; rolling 336-hour trial.

## 2. Staging sequence (not executed)
| Step | Operator action | Evidence / stop condition |
|---|---|---|
| S01 | Record branch head and original source fingerprint; run local qualification runner; preserve output. | All local tests and template checks pass; signed change ticket |
| S02 | Create separate isolated staging resources and provider application; inspect actual resource IDs/bindings, allowlisted origin/redirects. No production routes, secrets, data or collectors. | Redacted inventory and operator confirmation; stop on ambiguity |
| S03 | Take empty/pre-migration snapshots/bookmarks; apply identity migration 0001 and beta migrations 0001–0003 in order to the **isolated staging databases only**. Verify applied versions, integrity, statements, triggers, foreign keys and primary-first sessions. | Live D1 schema/trigger proof, one grant/cap under concurrency, documented forward recovery |
| S04 | Provision owner via verified issuer+subject with OWNER_ADMIN only through restricted path; configure provider MFA/recovery and test users. Configure secrets separately. | MFA/recovery UAT and audit, no role escalation, test credentials cannot access production |
| S05 | Build private app via pinned manifest builder; store generated artifact privately; copy exact generated asset allowlist. Configure separate asset Worker with worker-first mode, no public route, workers_dev/preview URLs disabled. | Asset hashes, route list and direct-origin denial; stop if worker or raw assets independently public |
| S06 | Configure private identity/feed/app bindings. Start with synthetic staging feeds, collectors/scheduled jobs OFF. No fallbacks to public Workers. Actual ADS-B/tile integration absent; only bind approved private source adapters after source tests and permissions. | Direct binding and absent/malformed key tests; source errors safely unavailable |
| S07 | Gateway uses new staging hostname only, all flags OFF, signup closed. Inspect DNS/Workers/Pages, CDN rules, preview URLs, provider redirects and existing public origin inventory. | Verified no production mutations; unauthorized protected endpoint requests denied |
| S08 | Under ticket authorization enable staged gateway and identity routes for synthetic tests only, then private app/explicit allowed feeds, owner dashboard. Enable feedback/account metrics only after purpose approval; optional analytics only with approved policy and explicit consent. Enable signup last and controlled cap. | Test journey with synthetic accounts; no actual public access or promotion |
| S09 | Run staging test matrix below, save redacted evidence and mobile screenshots. Confirm all P0 dispositions accepted; document unresolved risks. | All release gates verified or owner disposition where allowed; never accept unresolved Critical/High security/privacy |
| S10 | Pause signup; disable unnecessary instrumentation/collectors; retain approved staging test evidence. Present owner decision. | No production launch without new explicit authorization |

Do not treat a Cloudflare version URL as an isolated environment; verify actual bindings. Verify the configured private asset route invokes Worker before asset serving. Current provider documentation: https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/ and https://developers.cloudflare.com/workers/static-assets/binding/. CLI syntax and target account must be verified immediately before executing approved commands. No deploy command is included to prevent accidental use of the existing production account.

## 3. Staging acceptance test matrix
| Record | Execution / expected outcome | Result |
|---|---|---|
| SAT-01 NW-T-001–003 | Public page, new verified signup, invalid/unverified/replay, provider OTP delivery/recovery and generic responses; no protected data embedded. | NOT RUN |
| SAT-02 NW-T-004–008 | Trial -1s / exact expiry / +1s, fake client clock, concurrent signup/cap/retry, active session after expiry, extension, suspension/revocation, pause not disrupting existing trials. | NOT RUN |
| SAT-03 NW-T-009–012 | Owner MFA/recovery; ordinary role denied; account swap; all actual gateway, Pages/Worker, preview, alternate origin, assets, data/snapshot/diagnostic/old PWA routes; unknown paths/methods, CDN/cache/logout/offline/BFCache and authorized collectors. | NOT RUN |
| SAT-04 NW-T-013–016 | No optional event until opt-in; withdrawal; exact synthetic KPI reconciliation; feature counts not polling, mature cohorts; sink and DB outage, stale/partial health. | NOT RUN |
| SAT-05 NW-T-017–018 | Active/expired feedback; survey dismiss/retry; malformed/XSS/spam; owner triage/search/paging; export minimized and audit. | NOT RUN |
| SAT-06 NW-T-019–021 | Test-account export/correction/deletion through provider, identity DB, beta DB and backups; actual separate environments; snapshot/restore checked with post-backup revocations reapplied before reopening. | NOT RUN |
| SAT-07 NW-T-022–023 | Record approved feature/source inventory and terms. Representative local and staged workloads, per-tile entitlement lookup + map polling; p95 against agreed measured staging baseline + 200 ms target; error/degraded rates and quotas/cost, no collector regression. | NOT RUN |
| SAT-08 NW-T-024 | Desktop Chromium/Firefox/Safari where supported; physical Android/iOS, focus/contrast, touch navigation, expiry, logout and no persistent restricted data. | NOT RUN |
| SAT-09 NW-T-025 | Simulate auth abuse, mail/provider failure, feed/API health, queue/drop/analytics outage, quota and DB failures. Verify alert delivery and owner response/ack. | NOT RUN |
| SAT-10 NW-T-026 | Full synthetic verified signup → product use → feedback → expiry → owner extension → active again, including failed optional analytics. | NOT RUN |

Record runner, actual UTC time, revision, fixture IDs, expected/observed, sanitized evidence reference and reviewer for each case. No real personal data or tokens in screenshots, traces, console output. Physical-device and live tests cannot be inferred from local emulated viewport.

## 4. Operations, alerts and pause
- Owner opens/closes registration via MFA admin settings; reason, version and cap required. Confirm current users continue working with registration paused. If auth/protected-data failure suspected, disable gateway/product routes entirely and verify direct access denied. Do not bypass identity or redirect to old public product as fallback.
- Trial extension, suspension and revocation via audited owner action with explicit reason. Revoked entitlement cannot silently reinstate. Test after action, including already signed-in user. Expired verified users may give feedback when enabled.
- Minimum monitor candidates (proposed thresholds until staging baseline approved): any confirmed authorization bypass/secret leak = immediate stop; identity/provider repeated 5xx/OTP failure, protected route 5xx >2% for 5 min, unexpected signup/cap anomaly, stale/degraded source beyond its validated cadence, ingestion health failures/unknown coverage, D1/Worker/API quota approaching operator budget. Synthetic probe accounts classified TEST or isolated; do not generate fake public conversions. Alerts must not include emails, auth cookies/tokens, free text, map selections or raw provider payload. Confirm thresholds and contacts with owner; no monitoring/alerting provisioned by this runbook.
- Support feedback workflow: NEW → review/plan/resolve/close; collect minimum, restrict owner access, avoid forwarding raw private comments, record corrective actions separately. No unsolicited email surveys enabled.
- Privacy requests: authenticate requester using approved process; map issuer+subject → account → metadata and related records; review permitted exceptions with owner, verify deletion/export through provider, both DBs, audit policy and backups. Current code does not perform end-to-end rights requests. Do not manually delete interconnected records or defeat audit without approved flow.

## 5. Backup / rollback
Before staging migration/deploy: record exact isolated resource IDs, deployment versions, schema and recovery bookmark, permitted backup handling and expiry; validate provider D1 recovery capabilities for the actual plan. Proposed RPO 24h/RTO 4h awaiting approval. Provider docs: https://developers.cloudflare.com/d1/reference/time-travel/ and https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/. Code rollback and database recovery are separate; verify binding compatibility, never assume code rollback restores database state.

1. Pause registration, turn gateway/product off and verify denial independently. Stop collectors and optional ingest when needed. Preserve restricted incident/audit evidence; no public fallback.
2. Identify failed change, approved previous compatible Worker revision and data state. Rehearse forward-compatible recovery for additive migrations; do not drop tables as an automatic rollback.
3. If DB restore required, operate only on identified isolated staging data. Compare account/entitlement, consent withdrawal, deletion requests and administrative changes after the snapshot. **Restoring an old snapshot can resurrect revoked grants or withdrawn data.** Reapply verified changes, reconcile deletes/withdrawal and invalidate/revoke restored sessions before opening. If incomplete, remain closed; do not guess.
4. Verify schema/integrity and actual permissions, source health, owner role/MFA, trial boundary, expired/revoked access, local tests and targeted SAT cases. Record measured elapsed recovery and data loss.
5. Owner authorizes re-opening at staged cap; production launch is a separate decision.

Local Q-03 demonstrated the restored older entitlement is ACTIVE despite a later revocation; closed gateway blocked requests, explicit reconciliation restored denial before reopening. That is a local SQLite drill, not D1 Time Travel evidence.
