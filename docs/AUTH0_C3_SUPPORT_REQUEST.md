# Auth0 Support request — NordicWatch Gate C3
Status: READY FOR OWNER SUBMISSION; not submitted. 29 December 2026.

**Subject:** Intermittent skipped TOTP challenge / missing MFA method with challengeWith() in Post Login Actions

**Priority:** Staging release blocker; no production outage or unauthorized access observed. Select the corresponding non-production severity in the portal.

**Affected tenant:** Select the NordicWatch EU STAGING tenant in the authenticated portal (B2C Essentials, remaining trial active).
**Application:** NordicWatch Public Beta — Staging (Regular Web Application, Universal Login, passwordless email).
**Connection:** email; one pre-enrolled owner (TOTP authenticator). Exact tenant/user identifiers can be located by Support via the selected tenant and UTC timestamps; do not attach secrets or raw session/transaction IDs by default.

## Description (paste into ticket)

Our staging owner authentication uses two ordered Post Login Actions: the first is scoped to the exact client and owner subject, checks verified email and enrolled OTP, and invokes `api.authentication.challengeWith({type: 'otp'})`. The second requires a fresh provider authentication method with name mfa, type otp and a timestamp no older than five minutes (limited clock skew), then emits a signed custom MFA claim. It denies access otherwise.

Expected: after passwordless email verification, a separate authenticator challenge runs, then the second Action receives fresh OTP method evidence. Actual: intermittently, no authenticator prompt appears, and Auth0 returns access_denied: "Owner authenticator verification required" from our proof Action. This is a safe denial, not an unauthorized grant. Release qualification is blocked by unreliable owner sign-in.

Configuration: New Universal Login / Identifier First; OTP enabled; other MFA factors disabled; global Require MFA = Never; Customize MFA Factors using Actions = ON; risk assessment OFF; original Actions Node 22 in order challenge → proof. Trusted browser skip initially ON, default remember OFF, idle 7 days, max 30; changed to OFF for one bounded comparison and retained in staging by owner approval. Actual persisted setting at latest failure needs confirmation. No production changes. Essentials purchased, trial still active.

Reproduction: from a new private browser session, navigate to the staging site; perform edge owner-access verification if presented, then app email OTP. Expected separate TOTP prompt. On failure it is absent and the app shows Sign-in not completed. On success a TOTP prompt appears, login and token exchange succeed; app still denies product access because beta registration/account activation are closed.

Comparative evidence (UTC, from owner-supplied Auth0 logs/screenshots):
- 2026-12-28 22:28:02.190 — failed under temporary diagnostic Actions. Challenge logged challenge_requested / otpEnrolled=true; following proof logged email verified, not refresh, enrolled OTP, methods present, anyMfa=false, otpMfa=false, freshOtp=false. The proof denies.
- 2026-12-29 09:22:31.544 — successful with same diagnostic Actions. Second Factor Started 09:22:01.431; OTP Auth Failed 09:22:31.057 and OTP Auth Succeed 09:22:31.058; proof_accepted / anyMfa=true / otpMfa=true / validTimestamp=true / freshOtp=true. Success Exchange 09:22:31.777.
- Original Actions restored by owner (pre-diagnostic versions), intermittent failure again after email only.
- 2026-12-29 09:56:55.992 — OTP Auth Succeed under reported original Actions and Trusted Browser OFF, followed 3 ms later by OTP Auth Failed, then Success Login 09:56:56.499 and Success Exchange 09:56:56.726. Owner reported a subsequent positive repeat with both checks.
- 2026-12-29 19:10:54.939 — Failed Login with the same proof denial; owner observed only the email code, no authenticator challenge. Trusted Browser OFF was the approved baseline; persisted setting not independently rechecked at that instant.

The repository diagnostic versions only add static non-identifying logging; both use the same challenge and proof predicates as originals. We have seen both success and failure with diagnostic Actions.

Questions:
1. Why can a scoped challengeWith request appear to proceed to the next Action without an interactive TOTP challenge or provider MFA method evidence, contrary to documented expected behavior? Can Support correlate the above events to backend traces?
2. Are remembered sessions, passwordless transactions, trial/Essentials entitlements, or a known provider defect involved? Does disabling the dashboard option invalidate existing remembered-browser state or only hide the option?
3. Why do the successful attempts report OTP Auth Failed and OTP Auth Succeed within 1–3 ms of each other?
4. What supported method guarantees fresh enrolled OTP for the selected owner only, with verified evidence and no email-only fallback or remembered-device bypass? Please advise whether explicit MFA API verification is supported on Essentials for a dedicated confidential passwordless owner client, and how to avoid the same Action pipeline issue.
5. Please confirm whether any applicable limitation or fix exists for challengeWith / acr_values, and advise supported remediation and reproducible test steps.

We can supply additional redacted logs via this secure case if required. We will not weaken MFA proof or release the beta before qualification.

## References
- https://support.auth0.com/center/s/article/using-actions-mfa-authentication-method-is-missing-on-first-login
- https://auth0.com/docs/secure/multi-factor-authentication/customize-mfa
- https://support.auth0.com/center/s/article/how-is-passwordless-authentication-combined-with-the-mfa-api
