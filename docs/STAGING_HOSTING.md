# NordicWatch staging

Open [NordicWatch staging](https://nordicwatch-staging-51.rospiggen.workers.dev/). The root opens staging mode without query parameters. Check the seven-character revision in the browser title or the full commit in [version.json](https://nordicwatch-staging-51.rospiggen.workers.dev/version.json).

## Publishing

A push to `feature/adsb-staging-map-panel-20261211` in `rospiggen-cyber/NordicWatch-` triggers the NordicWatch staging UI workflow, including documentation-only pushes. Pushes to other branches do not publish here. Retain the branch to keep this automation active. A future branch rename requires updating the workflow filter.

1. GitHub Actions runs the Node regression suite and builds an isolated directory from tracked browser assets. A pre-deployment failure leaves the existing site in place.
2. Only the publish step receives the Cloudflare deployment credential. It uses the repository's existing credential. Prefer a separate least-privilege staging credential when available. The static Worker has no KV, database, secret, domain route or scheduled binding.
3. The workflow checks the revision, entry page and critical assets. Edge propagation can briefly serve mixed responses. A failed post-deployment check requires investigation and does not undo publication. For a rollback, revert the offending staging change and push the revert to the staging branch. Check the revision again after publication.

## Boundaries

This is a public, unlisted static preview of a public repository. Search indexing is discouraged. Never commit credentials, private fixtures or sensitive reports. The dedicated origin separates browser storage, service workers and permissions from production. The staging build forces the opt-in flag and labels sample content. CSP limits network connections to this origin and the staging ADS-B cache. Map tiles come from OpenStreetMap. Other feeds that depend on production or external APIs are unavailable here. No production API fallback is enabled by this deployment.

Hosting availability and source availability are separate checks. An HTTP 503 with NO_VERIFIED_SNAPSHOT from the staging cache means no verified current snapshot is available. The cause cannot be attributed to an upstream provider or to KV without additional evidence. Never interpret this as a verified count of zero.

## ADS-B staging cache incident · 15 December 2026

The read-only [health endpoint](https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev/health) and KV metadata established an upstream HTTP 429 at 2026-12-14 15:40:17 UTC. The stored retry deadline was 2026-12-15 15:40:17 UTC. The original response headers were unavailable, so the evidence cannot establish whether the provider supplied that duration or the prior code selected its 24-hour default. The five-minute cron remained configured. A one-hour snapshot TTL and a ten-minute freshness window explain why a cache miss is expected during a long pause.

The staged Worker source is in `cloudflare/adsb-cached-proxy.mjs`, based on the public staging smoke branch. Code-only release 711b7e6 retained the existing staged bindings, keyed authentication, schedule and KV gate. The one-time deployment and inspection workflows were retired after verification. Normal push automation publishes the UI only. Keep the prior Cloudflare version available for rollback and preserve the gate during any future release.

- The scheduled handler alone contacts the provider. Retry-After accepts seconds and HTTP dates. Missing or invalid 429 instructions retain the conservative 24-hour fallback. The five-minute minimum still applies. Never clear a gate, switch keys or alternate routes to work around limits.
- A 503 on /mil with UPSTREAM_RATE_LIMITED and COOLDOWN identifies an unavailable observation during a provider pause. A past deadline is permission for the scheduled collector to try again, never evidence of recovery. KV read failures return INTERNAL_STORAGE. Failed scheduled storage writes surface in the Worker job logs.
- Confirm recovery with a new checkedAt, available snapshot, /mil HTTP 200, correct source attribution, bounded timestamp and valid positions. An empty array on a failed response has no evidentiary value. An empty successful regional result does not establish absence of activity.
- Regression tests use synthetic records. Run node --test tests/adsb-cached-proxy.test.mjs tests/adsb-staging-panel.test.js to check gate preservation, replay of the recovery path, source freshness and browser cooldown handling.

## ADS-B quota monitoring

[Staging health](https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev/health) exposes the latest meter in `quota`. The Air Activity Snapshot shows the reading captured with the displayed snapshot or failure. A successful snapshot can predate the latest collection attempt. An open browser may retain the prior message until its cooldown ends.

- The meter starts with the first permitted scheduled attempt after installation. No historical usage is inferred. A null count means that no meter record is available. The local window covers at most 24 hours and starts at `observedSince`. It counts attempts, including network failures, and HTTP 429 responses from this staging collector only. It cannot observe other users of the key. KV consistency, overlapping executions and failed writes can affect counts.
- `decodedBytes` measures bodies actually read, after decoding transport compression. `unmeasured` counts attempts without a measured body. These values cannot establish billable data usage. Only timestamps, numeric statuses, sizes and selected quota metadata are retained in the existing gate record. Reads from the browser and suppressed cron runs add no upstream traffic or meter writes.
- `provider` is null when the last response lacks usable limit headers. Numeric RateLimit-Limit and X-RateLimit-Limit values are treated as unspecified windows unless explicitly suffixed with -day, -24h or -daily. The remaining counter must match the same header family and window. These are supported inputs, not a claim that ADSB.lol supplies them. A plan or key cannot be identified from a generic limit.
- Warning starts at 70% consumption. A confirmed daily reading at or above 90% pauses the collector for 24 hours, preserving any longer provider deadline. Other windows never trigger this daily guard. `retrySource` reports the controlling policy. The existing five-minute minimum and Retry-After protection remain in force. No new provider probe, account login or credential is required.
- To confirm the exact subscription, use the [provider account](https://www.adsb.lol/mmb) and compare the daily allowance with the [provider documentation](https://www.adsb.lol/docs/open-data/api). Never paste keys or login URLs into issues, chats, logs or browser code.

## OpenSky Network · independent staging test

An isolated manual test of [OpenSky state vectors](https://openskynetwork.github.io/opensky-api/rest.html) covers the Stockholm area (59–60° N, 17–19° E). This 2-square-degree query costs one state credit under the published anonymous allowance of 400 per IP per day. Other clients on the same outbound IP may consume credits. The remaining balance is the response header at the test time. Missing values are unknown.

On the staging branch, run `node tools/opensky-staging.mjs --sample` for one authorized test. Review the aggregate in `staging/opensky.json` before committing a new sample. Keep the report between tests to retain the waiting period. A local lock prevents overlapping runs in the same checkout. There is no global lock across clones. No test suite, build, browser reload or cron contacts OpenSky. The staging build alone includes the latest historical test card. Production HTML, ADSB.lol, map tracks, assessments, alerts and history have no connection to this test.

Each sample checks source time and position age against ten minutes, validates the requested area and deduplicates aircraft identifiers in memory. Only the aggregate and timing, status and credit metadata persist. A failed or unusable response has no verified count. No aircraft type or military status is inferred. A valid empty result covers the sampled feed only.

The local guard waits at least five minutes, honors the longer of Retry-After and X-Rate-Limit-Retry-After-Seconds, and waits 24 hours for an undated 429. At 120 remaining credits or fewer the card warns. At 40 or fewer the guard defers subsequent tests for at least 24 hours. Never change IP or authentication to bypass a limit. Confirm [OpenSky terms](https://opensky-network.org/about/terms-of-use) and authorization before any ongoing collection or redistribution.
