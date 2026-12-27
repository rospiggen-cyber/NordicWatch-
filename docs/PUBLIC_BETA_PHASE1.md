# NordicWatch Public Beta — Phase 1A access foundation

**Status:** development increment, not a deployable public beta. 2026-12-27. Baseline `9aeceae48301b6395ad061f817b3640753db849a`. Reference NW-URS-PB-001 v0.1 and NW-PB-BL-001 v0.1. No production changes, no live database, no live identity provider. No existing product file or production workflow modified.

## What the branch implements

- Isolated Cloudflare Worker gateway (staging configuration example only), exact path/method allowlists, origin validation, mutation origin checks, no protected caching, no anonymous product forwarding. Unknown static files/labs are denied by this gateway. All gateway, identity-route and product-route configuration switches default off. No deploy job or real binding IDs.
- D1-compatible SQLite schema, separate immutable provider identity association and entitlement, verified activation, one trial per subject and normalized email policy (no linking by email), 336 hours from server-side verified activation, transactional cap and initial grant/event triggers. Cap counts successful beta enrollments, not active trials; starts at 100 and registration closed. No client clock or client-provided role used.
- Provider-neutral private identity service contract. Gateway requires a current verified session from an explicitly configured issuer; owner role comes from database, MFA from trusted adapter. No bespoke passwords or cryptography. No identity provider selected or implemented; test fixture is strictly synthetic and exists only in tests.
- Owner APIs for registration settings and trial extension/suspension/revocation/reinstatement, with reason and version check to avoid lost updates; database triggers create application-level append-only audit. Extension moves end later, does not reinstate suspended/revoked accounts; reinstatement requires remaining trial and revoked accounts cannot be automatically reinstated. Account suspension/deletion orchestration remains separate work.
- Minimal authenticated account status, expired accounts denied feature access but can read own status. No personal data in API status response. Product data gateway requires separately configured exact path allowlist plus feature switch, active entitlement, and private service binding; no session credentials forwarded to data Workers. No arbitrary URL/query forwarding. No collector implementation changes.

## Provider adapter contract and unresolved decision

Use an approved managed identity provider (email verification, secure login/recovery, owner MFA, session rotation/revocation, CSRF/state/PKCE as applicable). Implement a separate private binding `IDENTITY` that exposes `/session` (GET, cookie from the request; validates freshness and revocation every call), `/auth/login`, `/auth/register`, `/auth/callback`, `/auth/recover` GET and `/auth/logout` POST. This draft contract is deliberately not a replacement for a real provider SDK. Adapter receives only the necessary session cookie/origin and callback query; it must enforce actual session validity, callback replay protection, secure cookie flags, verification, issuer, MFA and session expiry, rate limits and enumeration resistance. Return 401 for invalid sessions; verified successful `/session` result is JSON `{issuer,subject,email,verified:true,mfa:boolean}`. The gateway rejects issuer mismatch/unverified session. Provider redirects are restricted to configured HTTPS login origin (`IDENTITY_LOGIN_ORIGIN`, default issuer origin) or specific same-origin paths. Adapter must prevent open redirects and safely manage cookies; do not enable auth routing before testing these controls. Provider's real callback must complete verified activation as part of the end-to-end user journey; current explicit POST `/beta/activate` starts the trial at server activation, not at an unrelated earlier provider verification event. Implement browser landing/login/account UX and callback orchestration next. No test header, debug login, or fake identity endpoint in runtime.

The owner record is provisioned out-of-band from the verified issuer and provider subject, in the intended environment only, with role OWNER_ADMIN and MFA required on every gateway-mediated admin request. Do NOT provision an owner by email alone or auto-promote a beta user. The example database contains no owner or user account. Establish owner recovery process before any beta rollout.

## Staging-only integration / release blockers

1. Verify actual nordicwatch.eu, GitHub Pages and Worker origins/DNS/deployed source against repo. Public repository and old static copies remain independently accessible. Owner must approve private artifact distribution, visibility/migration, and what is deliberately public. No attempt to recall old downloaded files. Do not cut existing collectors or hide the public repo without explicit approved migration.
2. Select managed provider, sender and processing arrangements; implement real binding and test the provider flows, cookie policy and revocation. Select isolated storage and confirm Cloudflare D1 trigger/foreign-key/primary-read behavior, backup/restore and retention. The current schema uses SQLite-compatible triggers and primary-first D1 sessions (see Cloudflare references). Test actual concurrency, not just local mock invocation. This branch is not configured in a Cloudflare account.
3. Protect app distribution and each actual Worker origin with private service bindings or equivalent verified mechanism. This gateway denies its own unknown paths; it does not secure today's public Worker or Pages URLs. Retain all scheduled jobs with separate service authorization. Bind only approved source routes after full license inventory and skip push until ownership/expiry dispatch is enforced. Test direct existing origin requests independently before any release.
4. Migrate existing UI, assets, public landing, trial state display, registration/callback and logout. Replace existing `sw.js` caching policy in the **new private artifact**; public-only shell, no protected offline fallback, purge prior service worker cache, storage and account-specific state; stop polling when entitlement expires. Do not simply add this worker in front of existing static app and assume security. Integrate with map via same-origin protected API; remove direct platform-origin fallbacks. Test legacy URLs and account switching; users may still retain pre-beta public copies.
5. Account recovery/deletion, audit retention and privacy data rights, account migration, rate limiting, MFA and session verification, operational monitoring and provider outage checks all remain open. `admin_audit` is append-only via app/SQL triggers; privileged database operators remain powerful. Set policy and auditable retention mechanism before live use. No real email, owner ID, auth keys, binding IDs or secrets committed.
6. Existing production workflows unchanged; do not merge to main, configure live routes, deploy, enable registration or advertise public access before owner-approved release gates.

## Evidence and traceability (partial)

| URS area | Branch evidence | Disposition |
|---|---|---|
| AUTH-001–007 | Locked landing, binding contract, verified session input, mutation origin check | Partial; real provider and UX unimplemented; recovery/logout/session invalidation must be verified by adapter |
| AUTH-008 | DB role, MFA check, no public owner provisioning | Partial; real MFA/recovery and privilege lifecycle pending |
| AUTH-009–010 | Account state columns, isolated config example | Partial; lifecycle deletion and actual environment isolation pending |
| TRIAL-001–003 | `access.mjs`, `store.mjs`, SQL triggers | Local tests pass; real D1 concurrent activation and provider callback pending |
| TRIAL-004–005 | Own status JSON, boundary gate | Partial; app UI and all direct origins pending |
| TRIAL-006–007 | Audited optimistic versioned settings and entitlement changes | Local tests pass; staging admin workflow and audit retention pending |
| TRIAL-008–010 | Exact routes, explicit product allowlist, private binding, role/identity checks | Partial; no actual product origin or static migration |
| TRIAL-011–013 | No-store gateway and unknown static paths denied | Partial; existing PWA/cache migration, existing role/job migration and reminder not implemented |
| AN-001 | One registration and one grant event per verified beta activation | Partial; sign-in, expiry, suspension and other lifecycle metrics pending; analytics deliberately not enabled |
| NFR-006–008, 014 | Config template, fail-closed paths, mutation reason/audit | Local tests only; full security review and runtime controls pending |

## Local verification

Run from repository root with Node.js 24:

```sh
node --test tests/public-beta-access.test.mjs
```

Executed on Node v24.24.0: **16 passed, 0 failed**. Tests use actual SQLite schema and statements via `node:sqlite` with a minimal D1-interface façade; the private identity and feed bindings are synthetic. Covered: locked default, verified registration, 336-hour boundary, duplicate subjects and emails, cap/pause, owner MFA/role, extension/suspension/reinstatement/revocation, audit, CSRF/origin, exact routes, no-store, dependency faults, safe data content type, and identity redirect allowlist. No real provider, Cloudflare or production behavior is verified. Existing product test suite not run in this increment; no existing product code changed. No complete URS acceptance claim. This is Phase 1A only. Next increment requires the provider and deployment architecture decisions above.

## References (implementation guidance, not deployment verification)

- Cloudflare D1 Worker binding API: https://developers.cloudflare.com/d1/worker-api/d1-database/
- Cloudflare D1 read replication and primary-first sessions: https://developers.cloudflare.com/d1/best-practices/read-replication/
- Cloudflare D1 SQL: https://developers.cloudflare.com/d1/sql-api/sql-statements/
- Cloudflare Workers service bindings: https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/
