# NordicWatch Breaking News — decision policy and dry-run outbox

Status: staging development, not deployed or connected to an external provider. This increment is independent of the Finnish news vocabulary repair (PR #52). It does not modify existing collectors, scoring, service workers, beta credentials, PWA permissions, deployment workflows or production. It uses no secrets or real subscription endpoints.

## Why a separate gate

The v5.7 regional collector (`cloudflare/evidence-staging.mjs`) polls regional RSS feeds at most hourly, retaining derived topic tags, region mentions, times and links. Those records are **publication metadata, not canonical, verified incidents**. The Data Source & License Manager (`staging-sources.js`) records the regional press and legacy production/GDELT feeds as requiring review or blocked. A healthy fetch or a matching security term cannot authorize a push or establish a confirmed incident. No regional feed is added to an approved push registry here. No claims are inferred from the RSS title.

The former `BACKGROUND_ALERTS.md` path is for an optional ADS-B monitor, and the existing `sw.js` handler displays a generic military-activity FLASH. Do not repurpose that message or use its subscription namespace for news without a separately verified implementation. The event delivery feature is disabled by construction: this module cannot perform network requests and **all** reservations are `DRY_RUN_ONLY` with `delivery: NONE`.

## Server-side contract

`cloudflare/news-alert-core.mjs` exposes `evaluateNewsAlert(event, subscriber, policy, prior, now)` and `reserveNewsAlert(storage, event, subscriber, policy, now)`.

The caller must be a trusted server component that has already stored a canonical, reviewed public-news event or explicitly constructed a synthetic test. Never expose the evaluator or its review/verification/registry inputs as a public write API. Use opaque database-issued event/subscriber identifiers; do not put real push endpoints, authentication material, personal information or tactical details in them.

An event supplies a canonical ID and positive material revision number, origin, review status, source-health decision, broad region, event category, independent priority and explicit verification label, material change type, first/revision publication times, canonical storage time and validated source references. For sources the caller must supply the actual publication/update timestamp, evidence relation, health and, if relevant, independently reviewed authority citation. Source registry entries are controlled server configuration with exact HTTPS publisher origin, source kind, independently reviewed ownership/syndication group, explicit permission for push use, and synthetic/public scope. There are no default approved sources. Public source rights and actual source health must be verified before an adapter is enabled. No location/actor/intent/threat inference is performed.

Recipient policy requires explicit staging and tester opt-in, allowed region and category lists, and a minimum priority (default HIGH). Synthetic and public dry-run reservations have separate state namespaces. Expiry is 30 minutes from the supporting publication/revision by default, configurable 1–60 minutes; cached, replayed, historical imports and republished material are suppressed. A material correction/retraction requires a current authoritative correction source and a prior reservation for the same recipient. A previously planned dry-run notice is not evidence that a device received a push.

Critical requires official confirmation and an explicit official-warning or confirmed-major-incident basis. High reported cases require an approved official source or reliable media with a reviewed authority citation; corroboration requires at least two independently configured groups. Disputed or retracted events cannot initiate a new alert. Medium is separately opt-in, Low is excluded from push. Explicit category and broad region enums exclude tactical tracks. A preview uses fixed wording, a TEST prefix and opaque canonical ID; it contains no raw headline, exact location, attribution, threat claim, source URL or subscriber endpoint.

## Reservation / audit

The adapter requires transactional storage (e.g. a future SQLite-backed Durable Object). For a staging subscriber/event/synthetic-or-public scope, reserve the eligible revision and highest planned revision atomically. Identical/replayed/older revisions cannot reserve again; suppression can be re-evaluated if source health or preferences change while the revision is fresh. Keep an audit record of the decision (policy version, revision, timestamps and reason), never overwrite a successful reservation audit with a repeat, and record a planned preview as `DRY_RUN_ONLY`. The dry-run store is not an implemented delivery queue, delivery receipt, retry service or production outbox. The unit test uses serialized in-memory transactions, including a simulated transactional rollback. No actual storage binding is created, and no credentials are needed.

## Traceability (increment only; not full URS acceptance)

| URS | Implemented and exercised locally | Remaining |
|---|---|---|
| PUSH-003–006 | Preferences, independent priority/verification, source permission and source-health gates, safe preview | Real authenticated settings and canonical source-event adapter |
| PUSH-008–010 | Atomic revision reservation, duplicate replay prevention, meaningful correction, synthetic isolation, no production or delivery | Actual DO runtime, end-to-end subscription and dispatch separation |
| PUSH-012 | Transaction and failure rollback tests | Durable dispatch queue, retry/backoff, rate limits, TTL and retention |
| PUSH-014–015 | Publication, storage and evaluation timestamps; policy version, outcome and reason | Dispatch/acceptance/delivery telemetry, retention and operator monitoring |
| PUSH-016,018 | Default-off staging dry-run gate, kill switch, fixed minimal test payload | Real dispatch kill switch, monitoring and security review |
| PUSH-001–002,007,011,013,017,019–020 | Not implemented in this increment | Permission UX, deep links, subscriptions/unsubscribe, history, quiet hours, privacy/license controls |

Run `node --test tests/news-alert-core.test.mjs`. The repository staging Node suite also includes `tests/*.test.mjs` when staging is published. Do not interpret these tests as verified Worker runtime, real-user delivery, daily coverage, latency or browser-device acceptance.

## Release gates / next work

1. Review the real historical Finnish article against available source/cache evidence and finish PR #52 verification independently. Capture confirmed source gaps; don't equate no match with no activity.
2. Verify and authorize a small, original-publisher/official event-source set for alert use, with source-health/freshness metrics. Define canonical event creation, material revision and reviewed evidence fields before connecting the evaluator. Do not assume the current hourly regional sample can meet the URS 5-minute end-to-end target or 30-minute eligibility window. Measure cadence, review delays and coverage; do not change provider quotas or polling until approved.
3. Connect the decision engine to persisted canonical events and a dedicated staging-only transactional binding. Add bounded retention, access controls, idempotent retry/TTL and real Worker/runtime tests. Keep dispatch physically unavailable.
4. Build opt-in news preferences, authenticated subscription management, safe event details and notification history. Verify current browser/OS support and source licensing from authoritative documentation. Add staging-only VAPID credentials and separate subscriptions using the owner's approved secret-management path; never copy live credentials.
5. Add a separately reviewed Web Push dispatcher with scoped test subscriptions, test prefix, kill switch, provider acceptance vs actual device delivery telemetry, retry/backoff, burst protection, privacy review and Android/iOS device acceptance tests. No production connection, no live recipient or real incident push until explicit release acceptance.
