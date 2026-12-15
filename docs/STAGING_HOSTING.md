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
