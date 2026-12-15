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
