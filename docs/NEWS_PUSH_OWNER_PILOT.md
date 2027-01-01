# NordicWatch: staging news notification owner pilot

This is the next step after the breaking-news dry-run decision engine.
The branch is not an activation request. Production and existing aircraft-alert
subscriptions, registration code and VAPID credentials are unchanged.

## What this pilot does

- The authenticated staging owner gets **News notification test** in Beta account.
  Other tester slots cannot access the settings or transport API.
- Region, category, minimum priority and explicit opt-in are validated and saved
  server-side in the isolated `news-push-owner-pilot-v1` Durable Object.
- Preview evaluates a fresh, entirely fictional Finnish missile-related fixture
  through the existing decision engine and shows the reason for eligibility or
  suppression. Its timestamps and authority claim are synthetic inputs, not
  evidence of an actual missile incident. This preview cannot send a notification
  and does not create an outbox reservation.
- An independent user-initiated test transport sends an empty Web Push request
  to the current browser's subscription. Its dedicated worker, scoped to
  `/beta/news-alerts-test/`, always shows **TEST · NordicWatch** with static text
  indicating that no incident is being reported. The worker does not process
  payload content, track aircraft, or modify the existing map service worker.
- The endpoint is not retained server-side. The pilot has no scheduler, background
  event delivery, shared subscription registry, provider retries or public alert
  dispatch. The device subscription is created only after explicit user action;
  disabling opt-in blocks future server requests even if the device unsubscribe
  does not complete.
- One attempt per minute and five per UTC day (owner-wide) are reserved
  transactionally before egress. A failed or ambiguous attempt consumes its slot.
  The diagnostic panel reads the same ledger without reserving anything and shows
  remaining attempts, the applicable cooldown or daily cap, next available UTC
  time and reset time. Refresh diagnostics after the wait; no automatic retry.
  The provider status and numeric HTTP status (when available) are returned to
  the owner, not represented as delivered. No provider response body is exposed
  or retained.
  The panel separates browser notification permission, test worker activation,
  subscription/key match, local notification result and server send result.
  **Show local TEST notification** uses the dedicated worker's local notification
  API after saved opt-in and device permission. It can run with server transport
  disabled, uses a distinct fixed TEST label, and never invokes the provider or
  reserves a server attempt. A successful API call is not proof of display.
  A push already accepted by a provider may still arrive within its 60-second TTL.
- Egress is restricted to fixed provider hosts and endpoint path shapes for FCM,
  Mozilla and Apple. Redirects, unknown endpoints and arbitrary payloads are
  rejected. Provider compatibility needs physical-device testing.

## Activation gate

Only after review and deployment to the existing isolated staging Worker
(`nordicwatch-staging-51`), its owner may configure the following:

| Binding | Requirement |
|---|---|
| `NEWS_TEST_VAPID_JWK` | Encrypted Worker secret: newly generated dedicated P-256 private key JWK with kty, crv, x, y, d. Never reuse the aircraft or production key; do not enter private key material in chat, commits or logs. |
| `NEWS_TEST_PUSH_ENABLED` | Exactly `1` to enable the owner pilot. Absent or any other value disables. |
| `NEWS_TEST_PUSH_KILL_SWITCH` | Exactly `0` to permit transport. Absent or any other value disables. |

Every staging release explicitly configures transport disabled and the kill
switch on. A subsequent staging deployment therefore closes the transport gate
again. Until all conditions are met, the preview and preferences can be tested but
transport is disabled. Change the kill switch to `1` or remove the enable flag
to stop new requests. Key rotation requires disabling/re-enabling the browser
subscription. No keys are created or configured by this change.

## Acceptance procedure (owner on own device)

1. Sign in to staging, open Beta account → News notification test.
2. With transport disabled, select Finland, MISSILE INCIDENT and HIGH, opt in
   and save. Preview should show a TEST reported event and no delivery.
3. Switch to a different region or CRITICAL and save; preview should be
   suppressed with the applicable reason. Restore the original preferences.
4. With opt-in saved, refresh diagnostics and click Show local TEST notification.
   Verify actual device display even with transport disabled or the quota exhausted.
   Record permission, test worker state and local result separately. Then, after
   the owner separately configures the test key and enables transport,
   open the page in a supported browser or installed web app. Click Enable this
   device, approve notifications, then Send one TEST notification. Verify the
   UI distinguishes provider acceptance from actual device receipt.
5. To verify background delivery manually, immediately leave the page or lock
   the device after pressing Send. Record whether the notification appears,
   receipt time, OS/browser/app mode, and whether tapping opens the test page.
   Repeat after one minute if needed, within the daily cap. This immediate
   manual send cannot yet prove delivery from a later scheduled incident.
6. Disable the device and test opt-in; verify sending is blocked. Set the
   server kill switch to `1` again after the test. For a provider-accepted request,
   allow the in-flight TTL to expire before asserting that no new message arrives.
7. Test permission denial, revoked permission, unavailable provider, expired
   subscription, session expiry, and key rotation. Do not recruit other beta
   testers until this evidence is collected.

## Verification and remaining limitations

Run `node --test tests/news-test-push.test.mjs tests/news-alert-core.test.mjs
tests/beta-staging.test.mjs` as one command from the repo root. These tests use
in-memory transactional storage and mock provider egress; no network push is
sent. They validate session gates, default-off configuration, opt-in and
selection, fixture semantics, endpoint restrictions, signing, limits, and
provider-status mapping. The staging workflow packages the new modules and
requires the signing key binding to be encrypted if present.

The optional mobile-browser smoke test
`node --test tests/news-test-push.browser.cjs` requires Playwright with a working
Chromium installation (or NW_CHROMIUM_PATH). It exercises the disabled transport
UI and local notification API; real provider and physical-device receipt are not
covered by it. The isolated script bootstrap regression also covers the local
test, permission denial, quota display/refresh and provider HTTP failure.

Web standards: [PushManager.subscribe](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe),
[RFC 8292](https://www.rfc-editor.org/rfc/rfc8292), [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030).

Before any real alert is possible we still need approved source reuse rights,
a durable reviewed canonical-event ingestion path, per-device consent and
revocation tied to tester identity, a durable audited dispatch outbox and
expiry/retry policy, independent source health checks, actual Worker integration
tests, background delivery proof, and a separate explicit release decision.
Neither this pilot nor the earlier dry-run engine proves that the original
Finnish news item was actually present in a collector.
