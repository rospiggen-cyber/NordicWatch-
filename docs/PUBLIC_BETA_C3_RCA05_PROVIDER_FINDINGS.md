# NordicWatch — Gate C3 / RCA-05 supplier investigation update

**2027-01-01 | Supplier-reported findings; engineering investigation OPEN | Gate C3 HOLD**

Source: Auth0 Developer Support written response supplied by owner in current conversation; private support evidence is held separately. This sanitized summary intentionally excludes tenant/client/session/device IDs, personal identifiers, raw log IDs and tokens. No independent platform backend access or reproduction in this update.

## Supplier findings

- Execution ID counts represent uninterrupted runtime segments, not individual Action invocations. Two Actions can run under one ID; a failure after an MFA resume may expose only the resumed segment. Supersedes earlier inference of a missing Action based on the single execution ID.
- Successful non-owner test: supplier reports both Actions returned early in one segment; email authentication succeeded and product activation remained separately controlled.
- Successful owner test: supplier reports challenge Action, interactive TOTP, then proof Action.
- Failed owner test: supplier reports both Actions ran. Historical browser/device trust was honored despite disabled trusted-browser MFA; interactive challenge was skipped and automated MFA success recorded. Proof Action observed the older factor timestamp (~48 minutes prior) and rejected the transaction. Existing fail-closed control worked for this observed case.
- Supplier attributes retained trust to persistent tenant device cookies surviving application logout. Auth0 Engineering escalation remains open; no patch, remediation date or guaranteed fix supplied.
- Supplier confirms Flexible Factors and customized Post-Login orchestration remain supported on purchased B2C Essentials after trial. Keep written confirmation as subscription evidence; it does not demonstrate reliability.

## Security disposition

Do not weaken MFA, permit alternate factors, disable proof Action, or treat primary email OTP as TOTP. Existing five-minute freshness check rejects observed stale evidence outside window, but does not by itself establish proof unique to current authentication; a cached proof inside that interval is an unresolved qualification risk, not a demonstrated authorization bypass. Supplier suggests comparing TOTP completion time with primary authentication time. Before changing Actions, confirm exact field/type, primary method freshness, timestamp semantics, equality/ordering, and whether cached or automated evidence can be indistinguishable. A timestamp comparison alone is not unconditional transaction binding. Missing/ambiguous/future/stale evidence must deny. Retain two-Action model. No live changes here.

## Controlled staging retest proposal (not executed)

1. Fresh isolated private browser profile: close all previous private windows, open a fresh one; use staging only. Complete Cloudflare outer email OTP and then Auth0 primary email OTP. Confirm that a distinct Authenticator prompt appears; pause before entering the code. Record chronology in UTC and no credential or cookie values.
2. With no TOTP entered, verify protected account access remains denied within the same clean context; if cancellation is explicitly available, cancel and separately verify denial. Check no successful token exchange correlated to the incomplete transaction. Do not equate abandoned prompt with a completed negative/cancellation test.
3. Separately run positive clean session (correct Authenticator code once), verify factor event, sequential Actions, successful exchange and intended role outcome; then sign out. Inspect presence/absence of relevant tenant device cookies before/after logout, never values.
4. Repeat same-browser post-logout positive/negative cycles in controlled staging both within and outside the previous five-minute window; record whether prompt appears, exact sanitized correlation and account outcome. Compare fresh independent private profile. Any privileged response without current confirmed TOTP: stop, isolate, review supplier case.
5. Seek Engineering explanation/remediation, precise supported transaction-level proof or equivalent enforceable control, and evidence of reliable retest across browser/session conditions. Do not revoke enrollment or reset factors without separately authorized recovery plan. Do not modify tenant or production configuration.

Gate C3 remains HOLD until deterministic same-transaction TOTP and fail-closed evidence are established, defects dispositioned, and release approved. Role and privacy local qualification may continue independently. No production authorization change.
