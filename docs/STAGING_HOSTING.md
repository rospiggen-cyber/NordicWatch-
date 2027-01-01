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

## OpenSky Network · paused

NW-URS-048 applies to the public staging origin, including unlisted pages. The sample, report card and manual collector have been withdrawn. No live probes, background calls, map display, cached reports, quotas or fallback to OpenSky are enabled. Do not restore an older build containing the report. Use synthetic fixtures only during the pause.

Before considering reactivation, review the [current terms](https://opensky-network.org/about/terms-of-use), permitted purpose, public display, attribution, retention, quota and hosting. Document the applicable written authorization or narrowly applicable hobbyist feeder permission in the private requirements record. The automated test in `tests/opensky-staging.test.mjs` checks the pause without contacting OpenSky.

## Source Health in staging (NW-URS-049)

Expand **Source Health** at the top of the intelligence panel. The staging build adds the panel and its cache reader adapter. The ordinary site entry point, CSP, Worker configuration, refresh interval and alert rules are unchanged. The log holds eight changes in memory per page load. It excludes payloads, aircraft, exception messages and credentials. Other connections show observed browser policy blocks only. They are not independent provider health checks.

- The existing snapshot request supplies the initial status and quota sample. A successful response describes the saved snapshot. Check cache health reads the latest stored diagnostics from the staging Worker at most once per minute per page. Neither path triggers an upstream refresh. Read time includes the browser round trip and JSON parsing.
- Distinguish the cache HTTP status from the provider status. An explicit storage error identifies an internal failure. An unattributed 503 leaves the cause unknown. A passed retry deadline does not prove a successful refresh. The retry policy and deadline cannot reconstruct missing Retry-After or RateLimit-Reset headers.
- A fresh snapshot costs one estimated KV read. Expired or missing snapshots with diagnostics and successful health checks normally cost three. Neither route writes KV. Unknown paths remain unresolved. Estimates exclude other clients and scheduled work. At a five-minute cadence, 288 successful scheduled runs would use 576 reads and 864 writes per day (two reads and three writes per success). A deferred run still checks two keys. Confirm actual account-wide consumption in Cloudflare Analytics before changing limits.
- Validate with Node tests in tests/staging-health.test.mjs and run CHROMIUM_PATH=/usr/bin/chromium node tests/staging-health.browser.cjs OUTPUT_DIR against a fresh staging build. Browser fixtures intercept all requests. No provider probes are required.

## Staging map and mobile navigation (NW-URS-050)

The staging builder adds the map controls and styles. Full map expands within the browser viewport and exits with the same button or Escape. Views saves up to six named centers and zoom levels in local browser storage (`nw.staging.views.v1`). No feed history, observations or credentials are stored with a view. If storage is unavailable, the current page can still hold views in memory. Layer opacity applies to the current session and does not change observation quality or analysis.

The mobile dock offers Views, Legend, Reports and Intel. Close Intel with its button, Escape or a downward swipe on the sheet header. The layer panel keeps its existing Back handling. A failed background tile can leave overlays visible. The warning describes basemap availability only.

Run CHROMIUM_PATH=/usr/bin/chromium node tests/staging-map.browser.cjs OUTPUT_DIR on the generated staging directory. External requests are intercepted, including tiles. Verify on a physical phone separately before production acceptance.

## Data quality and traceability (NW-URS-051)

Open Data quality below Source Health for the key. Expand the status on supported map features, source reports and evidence rows for source, UTC timestamp and its meaning, data quality, uncertainty, gaps and the basis of any positive label. The three labels are alternatives, not an escalation scale.

- **Observed** applies only to a dated sample or position through the validated staging path. A position time is estimated from cache response time minus the already aged position field. A vessel import cannot acquire feed provenance from its name alone. Restored imports lack the in-memory feed reference and remain unknown. ADS-B and AIS freshness checks use ten and thirty minutes respectively at render time.
- **Assessed** applies to article relevance or a geographic match with a dated source and a supported reason. It never certifies the underlying event. No threat level is inferred.
- **Unknown** covers insufficient evidence, unverified imports, scheduled events, expired data and undated context. Test data and bundled examples carry a separate flag. A source label or a confidence score alone cannot promote a record.

Uncertainty describes evidence limitations. High marks incomplete timing, missing provenance or stale measurements. Elevated indicates indirect interpretation. An explicit source level is identified as such. Otherwise the panel shows unknown or not quantified. These qualitative labels have no statistical calibration. Source URLs are represented by HTTPS hosts without paths, parameters or credentials. Existing source links remain separate.

The staging-only build adapters fail on changed integration anchors. Recheck them when editing a legacy renderer. Views are evaluated when rendered. A saved report, screenshot or already open popup is not a continuous freshness check. Existing scores, alerts and data collection are unchanged. Run tests/staging-trace.test.mjs using Node and tests/staging-trace.browser.cjs with the generated output directory using Chromium. Browser tests use isolated fixtures.

## Staging appearance v1.5 (NW-URS-052)

The v1.5 STAGING badge and seven-character build ID identify the staging UI. The release version of the ordinary site is unchanged. The sun/moon button switches the existing OpenStreetMap background between dark (default) and original colours. The preference is saved locally as nw.staging.basemap when browser storage is available. The filter excludes map overlays, labels drawn by NordicWatch, attribution and controls. No extra tile provider, tracking or API key is involved.

Expand **Coverage, history & quota** for detailed snapshot diagnostics. Source status, imports and alerts are grouped at the bottom of Layers. The Source Health timer uses the stored cooldown deadline and device clock. It does not make requests, change scheduling, or verify recovery when it expires. The UTC deadline remains visible while counting down.

Verify the generated directory with CHROMIUM_PATH=/usr/bin/chromium node tests/staging-visual.browser.cjs OUTPUT_DIR. This test simulates cooldown and checks desktop and mobile controls, persistence, map layer separation and responsive menu bounds. Review tile contrast separately on the target display.

### v1.6 staging reports (NW-URS-053)

Opening Morning Brief or Evening Brief records a UTC snapshot in this browser on the staging origin
(`nw.staging.briefs.v1`, newest 30 combined, up to 24 selected records each).
Archive opens historical snapshots without resampling. The first report establishes a baseline.
Later reports compare selected records with the immediately preceding brief of either kind.
Omission can reflect filtering, truncation or coverage changes. Examples are excluded from comparisons
and evidence totals. A cached sample only documents cache coverage. Missing data cannot establish inactivity.

The archive contains local text including titles, source references and evidence. It does not sync.
Clearing site data removes it. Failed writes or invalid archives use tab memory with a warning.
Print / Save PDF uses the browser print dialog. Treat exported files as independent historical copies.
The report renderer adds no provider requests. Verify with the Node tests and
`node tests/staging-brief.browser.cjs <built-staging-directory>` using Playwright and Chromium.

### v1.7 Intelligence & Insights (NW-URS-054)

Choose Insights in Reports or inside a brief. The default reference is the latest saved brief.
Opening Insights from an archived brief uses that snapshot and only earlier UTC dates still retained.
The staging view reads the existing 30-brief browser archive. It makes no requests, writes no history
and does not change scoring, provider limits or alerts. Frequent saves can shorten the available history.

Each group counts distinct selected record keys per brief for the same source, scope and evidence class.
A cache sample represents a sample, never an aircraft count. Assessed relevance counts selected reports,
not confirmed events. Compare only the latest matching morning or evening brief on each prior UTC date.
Missing groups, missing days, capped selections, explicit degradation, uncertain timing and incomplete
news coverage for relevance groups are gaps. Test data, examples and Unknown rows are excluded.
A group must exist in the reference brief. Disappearance cannot be inferred.

The previous UTC day gives a descriptive delta only. The 7 and 30 day windows require at least 5 and
15 comparable dates respectively. For counts x, baseline m = median(x), MAD = median(abs(x − m)).
Flag when abs(selected − m) ≥ max(2, 3 × 1.4826 × MAD). This exploratory rule has a two-record floor
for constant series. It has no calibrated confidence level. Sampling time, filtering, local retention
and partial coverage can affect counts. Evidence links reopen stored source reports without writing.
Run tests/staging-insights.test.mjs and tests/staging-insights.browser.cjs against the generated build.

### v1.8 Geographic Insights (NW-URS-055)

Open Insights → Geographic Insights or use the shortcut in a brief. Select a saved snapshot with
the timeline. The map shows headline mentions for Iceland, Norway, Sweden, Denmark, Finland, Estonia,
Latvia and Lithuania. Select a country on the map or with the keyboard-accessible buttons. The country
shortcut scrolls to the evidence. The time axis steps through saved briefs, not equal time intervals.

The view reads up to 30 local briefs, each limited to 24 selected records. It uses the existing archived
title (at most 240 characters). Only sourced, dated relevance assessments with evidence qualify.
Count each record key once per explicitly named country using English and selected local names.
Multi-country titles can count in multiple countries. The match is textual. Geographic ambiguity,
unrecognized languages, inflected forms, missing articles and editorial selection limit interpretation.
No publisher location, activity, incident location or threat is inferred. Examples, test data,
unknown records and degraded or uncertain observations do not contribute.

Change compares the latest same-kind brief on a strictly earlier UTC date, even across a gap.
Both reports must include eligible mentions with the same set of country-specific sources.
Capped selections, incomplete news coverage and explicit degradation block comparisons.
A dash indicates missing evidence. Zero means equal positive counts. No archive writes or provider calls.
The local country outlines are simplified, clipped [Natural Earth 1:50m Admin 0](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/)
public-domain cartography (Lambert azimuthal equal-area centered at 63°N, 14°E). They are for display only.
Run tests/staging-geographic.test.mjs and tests/staging-geographic.browser.cjs with the generated build.

### v1.9 Executive Dashboard (NW-URS-056)

Choose Dashboard in the toolbar or Reports → Dashboard on mobile. This read-only overview reuses
Source Health diagnostics. Its last cache read and the archived brief have independent UTC timestamps.
Provider HTTP status, retry deadline, snapshot freshness, browser policy and internal storage errors
are distinct. Expiry of a retry deadline never establishes recovery. Quota belongs to the last
reported window. Missing counters stay unknown. KV reads are estimates for this tab only.

The dashboard reads the local archive on opening. It shows the three most recent briefs and separates
Observed, Assessed and Unknown counts in the latest selection. Test records and examples are excluded.
The number of prior UTC dates with the same brief type measures archive availability. The trend uses
the existing NW-URS-054 comparison, showing the first flagged group, otherwise the first comparable
group or a gap explanation. Comparable dates depend on source, scope and evidence class.
Review evidence opens Insights. No extra collection, retry, KV call or report write occurs.
Tests: tests/staging-dashboard.test.mjs and tests/staging-dashboard.browser.cjs with a built staging directory.

### v2.0 staging baseline (NW-URS-057, 2026-12-15)

Scope: PR #51 staging only. No production deployment, collector changes, provider probes or rate-limit changes.
The v1.9 reference commit is 38c0057. The release commit is recorded in version.json.

- The build publishes only tracked assets in tools/staging-assets.txt and its generated metadata.
  Review the allowlist when adding an asset. Deployment tooling and tests stay outside the asset root.
- The staging CSP authorizes local scripts and hashes computed from the final HTML. Inline event
  attributes are blocked. Inline styles remain enabled for existing layouts and Leaflet. The referrer
  policy sends at most the origin. Browser policy blocks do not establish provider outages.
- The offline cache is keyed by commit. Only installation populates the app shell. Runtime requests
  cannot persist arbitrary query strings, errors or data responses. Network failures fall back to
  the matching shell resource. A failed script request cannot receive the home page as a substitute.
  Reports remain separate in browser storage. External data and map tiles still require connectivity.
- Staging publication and PR checks use pinned Node 24 actions, checkout without persisted
  credentials and explicit Node 22 tests. The staging CLI uses npm ci with scripts disabled and a
  reviewed lockfile. Secrets are scoped to the publish step. Production jobs retain their own setup.
- Recheck tools/staging-cli with npm audit after dependency updates. Wrangler 4.173.1 installed from
  the lockfile with no known audit findings at review time. Vendored Leaflet JS and CSS match npm
  1.9.4 byte for byte. Its license ships with the bundle. Dependency advisories can change.
- Gitleaks 8.30.1 reviewed both reachable branch histories and the generated static site with redaction.
  One historical test identifier (exerciseKey) triggered a generic rule. No credential was identified.
  Keep scanning enabled. This check does not verify permissions or rotation of hosted secrets.

Run node --test tests/*.test.js tests/*.test.mjs, build a fresh directory, then run each
tests/*.browser.cjs using Node with the build directory argument and CHROMIUM_PATH set.
The staging-offline suite runs a loopback server and a real service worker. Other UI tests simulate
sources. This verifies error handling without measuring actual provider quota or account KV usage.
Residual work includes inline style removal where supported, physical-device and non-Chromium
coverage, regular lockfile updates and review of the deprecated transitive node-domexception package.

### v2.1 Maritime Dashboard (NW-URS-058, staging only)

Open the Maritime Dashboard in the sidebar (Intel on mobile). Filter Cargo, Tanker, Passenger
and Fishing by reported AIS codes, then choose View map. The map shows selected rounded positions
only. A type is a self-reported category, not proof of identity, civilian status, intent or a verified
journey. The AIS layer does not enter scoring, imports, trails or alerts. It is not for navigation.
Zero within a selected sample cannot establish inactivity. An unavailable sample is shown as a dash.

© [Fintraffic / Digitraffic](https://www.digitraffic.fi/en/marine-traffic/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). NordicWatch filters, deduplicates,
rounds and summarizes these data. Provided as is. See [attribution terms](https://www.digitraffic.fi/en/terms-of-service)
and [request guidance](https://www.digitraffic.fi/en/support/instructions/).
The published V1 limit without the identifying header was 60 requests/minute per IP at review.
The collector sends Digitraffic-User without personal information. No higher allowance is assumed.

- Only the new nordicwatch-ais-staging service runs this collector. It uses one SQLite-backed
  Durable Object, its own ten-minute cron and no KV binding. A first read on an uninitialized
  service schedules a one-time bootstrap. Later reads never trigger provider requests.
  Only /ais is permitted by the staging page. /health exposes diagnostics without positions.
  The public cache carries no vessel identifiers, names, routes, destinations or speed.
- Each cycle reads at most two fixed HTTPS endpoints sequentially, locations then vessels.
  Reserve attempts before I/O, up to 288 per UTC day. This is a local ceiling, not the provider
  balance. 429 pauses for at least one hour. Honor longer Retry-After deadlines. Other failures
  use increasing delays. Attempts include reserved requests even if the network call never starts.
- Select the newest position per eligible identifier from 58.5–61.5°N, 19–31°E, within 30 minutes,
  matched to type metadata no older than seven days. Include codes 30 and 60–89 only. Keep at most
  300 positions at 0.01° resolution in the latest sample. Hide points after 20 minutes of sample
  age, after 30 minutes of position age, or on an unsuccessful cache result. History stores up to
  36 aggregate samples. The panel displays the last six within six hours, including cap indicators.
- Browsers read only the staging cache, normally every ten minutes in a visible tab. The manual
  button shares a one-minute local gate. Browser refreshes cost staging reads but cannot clear
  the provider cooldown. An upstream error, a storage error and a browser read failure differ.
- Regression checks include tests/ais-staging.test.mjs, tests/staging-ais.test.mjs and
  tests/staging-ais.browser.cjs. Run tests/ais-runtime.cjs with NODE_PATH pointing to the locked
  staging CLI node_modules to exercise actual workerd and SQLite with intercepted provider calls.
  Use manual redirect handling in workerd. Reject non-success status without following redirects.

### v2.2 Regional civil AIS and historical density (NW-URS-059, staging only)

This revision supersedes the v2.1 spatial filter. Fintraffic / Digitraffic
[marine AIS](https://www.digitraffic.fi/en/marine-traffic/) retains the same
traffic budget, terms, freshness rules, redaction and total cap. Accept the
window 53.3–66.4°N, 9.5–31°E excluding the northwest corner above 59.4°N
west of 16°E. These are selection bounds, not evidence of reception.
Take up to 20 newest positions per populated window (Sound, west, north,
Finland, remainder, in that priority for overlaps), then fill the remaining
places by recency. This sample is unsuitable for estimating traffic totals.
Keep baltic-v1 history separate from untagged Gulf pilot samples.

No verified openly licensed current feed was established for the Swedish west
coast or Öresund. Do not connect subscription feeds or assume that a publicly
viewable map allows republication. Keep the 2023 historical layer separate
from recent maritime markers, alerts, reports, scores and assessments.
Blank cells and missing images cannot establish an absence of traffic.

[EMODnet Human Activities](https://emodnet.ec.europa.eu/en/human-activities),
Vessel Density, metadata ID 0f2f3ff1-30ef-49e1-96e7-8ca78d58a07c.
This data was downloaded from the EMODnet Portal (https://emodnet.ec.europa.eu/en/).
The data originator is Cogea Srl. This data product was created by EMODnet,
is owned by the EU and licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
See [terms of use](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products).
Mean vessel hours per km² per month, derived from AIS, with incomplete reception
and unquantified uncertainty. The metadata reports satellite data loss from
June 2024. We chose 2023 to avoid that known gap. No claim of completeness.

Regional crop and reprojection rendered by https://ows.emodnet-humanactivities.eu/geoserver/ows
using WMS 1.3.0 GetMap, image/png, transparent=true, default style, EPSG:3857,
bbox 1057535.163,7038683.744,3450904.215,9987189.931, 1600 × 1971,
time 2023-01-01T00:00:00Z, layers emodnet:vesseldensity_NNavg.
NN is 01 fishing, 08 passenger, 09 cargo or 10 tanker. GetLegendGraphic
returned identical PNGs for all four layers. The browser requests local files
on demand. No runtime WMS requests, third-party keys or additional storage
bindings. Recheck terms, dates, scale and coverage before replacing assets.

If a scheduled tick arrives up to a minute early after a successful response,
the object defers that tick to the full ten-minute deadline using its alarm.
The collector rechecks the budget and deadlines when the alarm fires.
This does not create periodic polling or retry a 429 early.

## Staging ADS-B authentication · 15 December 2026

The collector sends one x-api-key header to the fixed provider endpoint per
permitted run. Store the raw value only in the staging Worker secret. The
collector accepts surrounding whitespace, matching quotes and a pasted
x-api-key prefix. Embedded newlines and invalid formats disable collection.
No anonymous fallback, key rotation, alternate endpoint or immediate retry.
The public configured flag checks format and bindings only.

A provider HTTP 401 appears as UPSTREAM_AUTH_REJECTED. The staging endpoint
may return 503 when no fresh cache is available. The quota.unauthorized
counter covers 401s in the same measured window as quota.requests.
Only fixed hints derived from the first bounded error chunk are displayed.
These hints cannot prove account or key status. Never copy a response body,
credential, login link or request headers into logs, tickets or test output.

Consecutive 401s defer scheduled collection by at least 10, 20, 40 and then
60 minutes. AUTH_BACKOFF denotes the local pause. A later provider deadline
or daily stop prevails. Preserve the gate even after credential maintenance.
Check the account and key validity privately if failures persist. Change the
staging secret only with explicit approval. Confirm recovery after a normal
scheduled fetch via /health and /mil. A prior snapshot or a 200 on /health
alone is insufficient. Verify repeated successes before closing an intermittent
incident. See tests/adsb-cached-proxy.test.mjs and tests/staging-health.test.mjs.

### v2.3 Maritime Insights and Coverage Map (NW-URS-060, staging only)

Open Maritime Dashboard and choose Coverage Map or select an area directly.
Use the map selector to change areas. The 2023 viewer can switch vessel classes
at a fixed zoom and adjust opacity. Closing either overlay restores the prior
maritime layer setting. The two overlays are mutually exclusive.

The browser groups the existing fresh Fintraffic selection into approximate
windows in staging-ais.js. Each rounded position goes to the first matching
window, including shared edges. Other areas contains remaining points.
Bars show relative counts by reported type, scaled to the largest displayed
area. Hidden types remain distinguishable from missing observations.
The map groups visible positions into 0.5° longitude by 0.25° latitude cells.
Cells differ in surface area. A filled cell indicates at least one selected
position, with no inference about receiver range, density or continuous
coverage. Blank cells are unknown. Age, sample caps and reception can all
affect counts. See v2.2 for source terms and sampling limits.

The timeline uses the latest six slots from the same scope within six hours.
It shows aggregate selection sizes at collection before browser filters or
position expiry. A gap represents an interval exceeding 15 minutes. A star
marks truncation. No regional history or vessel tracks are retained. The
display makes no new provider calls, writes or operational assessments.
Run tests/staging-ais.test.mjs and tests/staging-ais.browser.cjs for coverage,
filtering, expiry, historical comparison, map transitions and request counts.

## v2.4 Data Source & License Manager · NW-URS-061

Open the manager below Source Health in the side panel or mobile Intel sheet.
The nine public records in staging-sources.js describe the dashboard's main
sources and groups. Individual imported records, linked apps and publisher
agreements still need their own checks. The review date records a project
review. A missing expiry does not establish perpetual permission.

- Open identifies an open licence with applicable service terms. Review
  identifies outstanding questions. Only the existing keyed ADS-B cache
  reader retains a staging exception in that category. No commercial launch
  is approved. Paused and Test only have no remote grant.
- ADS-B, AIS, historical images and base tiles each have a separate browser
  permission. A user can pause a display in session storage and reload this
  tab. Resume removes only that preference. It cannot grant other access.
  Read-only Source Health checks remain available. No provider request is
  initiated by the manager. A reload runs the usual unpaused page reads.
- For a dated grant set expires to a canonical ISO UTC timestamp with
  milliseconds. An invalid or elapsed date denies new guarded loads. Review
  changes through staging tests and a versioned build. This client policy
  cannot revoke previously downloaded material, enforce access on public
  endpoints or stop scheduled Workers. Configure provider-side controls and
  approved server-side expiry before enabling any time-limited agreement.
- Counts are last reported by the normal browser readers. API windows and
  local budgets are distinct. A daily limit is shown only for DAY telemetry.
  Plan examples use [sponsor pricing](https://www.adsb.lol/sponsor) reviewed
  2026-12-16. At five minutes, one call per interval is 288 calls per day.
  The example excludes transfer and hosting charges. Account costs, actual
  entitlements and the cause of intermittent 401 responses remain unverified.
- The paused aviation provider has one register label. The build test still
  rejects its data, URLs and integrations. Export includes only the public
  static register, excluding telemetry, storage preferences and credentials.

Run tests/staging-sources.test.mjs, tests/opensky-staging.test.mjs and
tests/staging-health.browser.cjs with the staging build. Check the offline
shell and mobile focus alongside expiry, policy, budget and export cases.

## v2.5 STAGING — News Intelligence and Scan Cards (NW-URS-062)

The staging build includes a reviewed selection of official publication metadata in
`data/staging-bulletins.json`. This is a static release snapshot. No scheduler,
provider credentials, new Worker, production news feed or GDELT requests are used
for this index. The previous stored-report view remains separate.

* [Sveriges riksdag, written questions](https://data.riksdagen.se/dokumentlista/?doktyp=fr&sort=datum&sortorder=desc&utformat=json&sz=80)
  — source credit required under the [reuse terms](https://www.riksdagen.se/sv/dokument-och-lagar/riksdagens-oppna-data/anvandarstod/anvandningsvillkor/).
  Keep dok_id, titel and publicerad at day precision.
* [European Commission Press Corner](https://ec.europa.eu/commission/presscorner/api/rss?language=en&pagesize=100)
  — [EU legal notice](https://commission.europa.eu/legal-notice_en), © EU,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for eligible EU-owned content.
  Keep the detail link ID, original title and pubDate converted to UTC.

To refresh, review both licences and the selected documents, exclude exceptions,
third-party material and personal data, and replace only the reviewed metadata.
Record each actual retrieval time in UTC (seconds, Z). Never redate a stored file
when rebuilding. Compare each ID, title and date against the original response.
Update selection-specific test expectations and the reference time in
`tests/staging-news.test.mjs` and `tests/staging-news.browser.cjs`. Run the Node suite,
build staging and run the browser test with the generated directory as its argument.

The first matching title rule assigns one topic. The detail view shows the match,
source and publication date. Publication is the only supported claim. No automatic
incident, alert, threat, archive signal or score results from these titles.
The oldest capture determines archive status after 48 hours. Date filters use UTC
calendar days. Missing data gives unknown coverage. Specialist filters reuse
`NordicWatchScanCards.describe` to distinguish positive current records, unavailable
counts and current zero counts (visible under All). Civil AIS is linked separately.

## v2.6 STAGING — My topics and specialist coverage (NW-URS-063)

Select a topic card and use Follow topic. My topics opens unread entries for
followed topics across all dates. Use the reading list selector to see read,
unread or all followed entries. Clear resets the view filters. Use Unfollow topic
or Mark unread to reverse individual choices. Opening a document does not mark
it as read. Unread describes local reading state, regardless of publication age.

The local key `NW_STAGING_READING_V1` stores topic IDs and up to 500 document
ID/date pairs per browser profile and origin. A changed publication date counts
as a different entry. A title correction alone keeps the existing read state.
No account sync, notifications, remote queries or new collection schedule.
Storage failures leave changes in memory until reload. Clear this key to reset
all reading state. The v2.5 release selection and 48-hour archive rule still apply.

Each specialist check appears in exactly one of With records, Zero matches
and Gaps. The input note explains which dataset the check uses. A checked input
with no matches only describes that window. Civil AIS and the official publication
index stay separate from the specialist inputs. Local checks cover all three
groups, reading filters, reload, storage failure and mobile navigation in
`tests/staging-news.browser.cjs` plus preference validation in `tests/staging-news.test.mjs`.

## v2.7 STAGING — Reading Brief (NW-URS-064)

Under News Intelligence, expand Reading Brief. Follow a topic using its card
to enable the read progress bar and local text download. Topic buttons open
unread items, or all entries in the topic once every item is marked read.
The denominator covers accepted documents in followed topics across all dates.
A local read mark conveys no assessment or verification.

The two publisher buttons cover all topics. Each reports its own capture time
and selection size. A source without usable items has unknown coverage and
cannot be opened. A capture older than 48 hours is marked Archive only.
The oldest capture determines the overall archive warning. These are capture
times for a static selection. No live health or publication cadence is inferred.

The TXT download includes reading state, publication dates, titles, links,
attribution, topic matches and coverage caveats. Source status covers both
publishers, even if only one contributes followed titles. Export is disabled
without matching documents. The file stays on the device and may reveal
personal reading preferences. No additional storage key or remote service.
Tests in tests/staging-news.test.mjs and tests/staging-news.browser.cjs check
mixed capture ages, unavailable data, topic isolation, downloads and navigation.

## v2.8 STAGING — Situation Dashboard (NW-URS-065)

Dashboard opens a four-card summary above Source Health, quotas and archived
briefs. The map remains the default. Open Dashboard on startup stores a local
choice in `nw.staging.home`. Each card opens its supporting panel or filter.
No dashboard action schedules collection or fetches a new provider snapshot.

* Air shows the Nordic selection after existing staging validation, with a
  current cache diagnostic and a maximum age of 600 seconds. A valid zero
  remains distinct from an unavailable count.
* Civil maritime shows the selected Fintraffic / Digitraffic sample before
  display filters (CC BY 4.0, partial, capped at 300, 20-minute cache limit).
* News counts documents in the static selection, including archived material.
  Coverage gaps count the ten specialist checks without a current count.
  Staging examples can affect the latter. Neither is an incident count.

Opening Dashboard reads the previous local summary. Only a timestamp and four
counts, including null for unavailable values, are saved in
`nw.staging.situation.v1` on opening and on count changes while visible.
The displayed baseline stays fixed until Dashboard is reopened. Tabs share
the last saved summary. No positions, IDs or provider responses are stored here.
Comparisons describe displayed selections. Caps, differing sample times and
coverage changes preclude interpreting them as traffic or threat trends.
A missing value never yields a numeric delta. Browser storage failure limits
comparison to in-memory state. See tests/staging-dashboard.test.mjs,
tests/staging-dashboard.browser.cjs and tests/staging-offline.browser.cjs.

## v2.9 STAGING — Maritime Intelligence (NW-URS-066)

Open Maritime Dashboard and choose an area in Selection timeline. Drag the
slider, step with the arrows or select a bar. Latest follows the newest
available sample. This does not rewind the map, alter type filters or request
new data. The timeline uses all types at collection. The current map may
show fewer positions as individual records age out or filters are applied.

Source: © Fintraffic / Digitraffic, CC BY 4.0. Up to 36 Baltic samples
over six hours. The staging cache provides total counts only for earlier
samples. When the browser receives a complete validated Baltic selection
it partitions the rounded positions into the existing coverage windows.
Only timestamp, size, cap status and seven counts are retained in
`nw.staging.civil.baltic.v1`. The app filters and prunes on use. A dormant
browser can retain the last saved file until reopened. Missing intervals
are never interpolated. No vessel identities, routes or coordinates are
added to storage. Browser storage failure limits regional history to memory.

Regional shares are descriptive. Two positive counts 5–15 minutes apart
with matching cap status permit a share comparison. Sample composition can
change through sampling alone. Raw count comparisons stop at gaps, caps or
missing counts. An exploratory review flag requires 3–6 preceding adjacent
uncapped samples. Absolute difference from their median must reach the
largest of 5, 25% of the median and 3 median absolute deviations, rounded up.
This is a display heuristic with no statistical confidence claim. No estimate
of movement, traffic volume, incident or threat is produced. The EMODnet
density layer remains a separate historical reference.

Regression: tests/staging-ais.test.mjs and tests/staging-ais.browser.cjs.

## v3.0 STAGING — Command Center (NW-URS-067)

On desktop use Command Center in the header to return to the top of the
sidebar. On mobile open Intel. Six shortcuts summarize ADS-B cache health,
selected civil AIS positions, publication count, specialist coverage gaps,
followed topics and the reported daily ADS-B limit. Open a card for scope,
timestamps and evidence. The UTC clock is browser time, independent of sample
age. Unknown daily limits stay unknown. Publication counts include archives.
Specialist checks can include test layers. No threat assessment is calculated.

Customize changes the order and visibility of shortcuts. One must remain.
Reset layout restores the six defaults. Only allowlisted module IDs are
stored under nw.staging.command.v1. Changes are session-only when local
persistence fails. Visibility does not authorize or disable a provider.
Source Health and the license manager remain accessible independently.

Map views includes six named regional shortcuts and Nordic overview.
Previous view swaps the last two centers and zoom levels reached through
these controls or saved views. It is local to the tab and does not restore
layers, filters or historical data. Moving the map can cause ordinary tile
loads. No new feed, API, worker, license or quota change is introduced.
OpenSky stays paused. Source onboarding awaits a confirmed API or license.

Tests: tests/staging-command.test.mjs, tests/staging-visual.browser.cjs,
tests/staging-map.browser.cjs and tests/staging-offline.browser.cjs.

## v3.1 STAGING — Current Situation and System Health (NW-URS-068)

Command Center starts with five analytical cards. Select a card for scope,
timestamps, counts and limitations. The new card order uses a separate local
key, nw.staging.command.v2. The old technical layout is left untouched.
The persistent coverage strip opens the dedicated `/#system-health` view.
It contains existing cache diagnostics, provider failures, quota, KV, cooldown,
specialist gaps, publication status and licensing controls. Opening this view
does not initiate a manual provider or cache check.

Significant changes and areas requiring attention reuse the v2.9 AIS median
review rule described above. A pattern also requires three consecutive changes
in the same direction as the qualifying deviation. Capped, missing, stale or
incomparable samples cannot trigger these assessments. Area counts at capture
can still be displayed as context. The regional breakdown at collection can
differ from the number of positions still fresh on the map.

Confidence concerns only the maritime trend. It is unknown without current
observations, insufficient without a comparable baseline and limited even
with one because only a single partial source supports the comparison.
Latest verified observations means source and freshness checks on accepted
staging samples. It does not imply independent confirmation. Dated titles,
demo layers and activity scores do not feed these findings. No threat score,
new API, additional feed requests or license change.

Tests: tests/staging-command.test.mjs, tests/staging-ais.test.mjs,
tests/staging-health.browser.cjs and tests/staging-visual.browser.cjs.

## v3.2 STAGING — Historical baseline (NW-URS-069)

Command Center → Historical baseline compares civil Baltic AIS snapshots.
This view is separate from the six-hour timeline, saved briefs and Command
Center review flags. It uses no additional requests. The browser starts a
new history when it receives complete validated baltic-v1 samples. Earlier
six-hour selections cannot reconstruct the pre-cap population.

* All areas uses the eligible civil count supplied before selection of up to
  300 rows. This count can exceed the map count. It reflects partial reception
  and provider filters. Regional counts are kept only for uncapped samples.
  Zero regional matches have unknown coverage and are excluded.
* Local key nw.staging.baseline.baltic.v1 holds the latest valid aggregate per
  UTC hour for today and the preceding 90 UTC dates, up to 2,184 entries.
  Fields are sample time, eligible count and seven counts or null. No vessel
  IDs, coordinates or raw observations. Pruning runs on use. A dormant browser
  can retain older entries until reopened. Storage failure limits new history
  to the session. Background collection is not guaranteed.
* Compare the current sample (maximum age 20 minutes) to the same UTC hour
  on prior dates. Require 5/7, 15/30 or 45/90 dates. Same weekday restricts
  the 30/90-day choices to 4/12 dates and requires 3/8 respectively. One
  sample represents a snapshot within an hour, never an hourly traffic total.
* Report median, median absolute deviation and signed count difference only
  with sufficient evidence. Review if absolute difference reaches the largest
  of 5, 25% of median and 3 MAD, rounded up. This exploratory rule cannot
  distinguish coverage changes from activity. No alerts, threat inference,
  score changes or new provider permissions.

Tests: tests/staging-baseline.test.mjs and tests/staging-ais.browser.cjs.

## v3.3 STAGING — What Changed? 2.0 (NW-URS-070)

Open What Changed? from the toolbar or Command Center. Save review explicitly replaces one local checkpoint with the displayed selection. Refresh view reads existing app state without requesting data. Neither opening nor refreshing advances the checkpoint. Stored report changes opens the previous event comparison with its independent read state.

The browser stores the review time, aggregate counts and sample times, public document IDs with revision dates, and a count of missing specialist inputs under `nw.staging.review.v1`. No tracks or positions are saved by this feature. Clear this key to forget the checkpoint. Storage failures limit persistence to this session.

Compare eligible Baltic civil AIS positions before the 300-position map limit and Nordic cached ADS-B counts only when each sample was valid at review time (20 and 10 minutes respectively) and the second is newer. A verified empty air sample can count as zero. Missing coverage, repeated timestamps and mixed staging checks never establish activity changes. Document differences describe the curated index, including archived material. A removed entry is not a retraction. The AIS-only day and week options need a local sample for the same UTC hour one or seven days earlier. No backfill.

Verification uses tests/staging-changes.test.mjs and tests/staging-ais.browser.cjs with isolated fixtures on desktop and mobile.

## v3.4 STAGING — Evidence Panel (NW-URS-071)

Select any Current Situation card, or open Evidence Panel in What Changed? or Historical baseline. The dialog freezes the displayed finding, UTC snapshot time, source, quality, uncertainty, gaps and method. Reopen after refreshing the underlying view to inspect a newer result. Escape returns to the underlying view. No new storage or data requests are needed.

Observed describes validated source selections or document index changes. Assessed describes supported comparisons within the selected sample. Unknown covers insufficient or inconsistent evidence. Mixed test data labels specialist diagnostics separately. A verified zero aircraft count is valid. Missing reports cannot establish inactivity. Partial single-source counts do not establish intent or threats. The short-term Command Center comparison uses the map selection and requires uncapped history. The Baltic baseline and What Changed? use eligible totals before the map limit.

Tests cover supporting series, timestamp and count mismatches, missing and flagged data, document links, nested dialog navigation and responsive layout in tests/staging-command.test.mjs and tests/staging-ais.browser.cjs.

## v3.5 STAGING — Confidence scoring (NW-URS-072)

Open Confidence level for the short-term civil AIS comparison. Each Evidence Panel freezes its own rating at the displayed snapshot time. Latest verified observations rates AIS and ADS-B separately. The four factors show sample age, coverage, source checks and independent confirmation. Source checks cover the accepted format and provenance. They cannot verify real-world accuracy. No additional storage or network requests are used.

* Unknown applies when validation or comparison prerequisites fail. A repeated snapshot cannot support a change. Publication revisions and mixed staging diagnostics cannot establish event or activity confidence.
* Low applies to otherwise usable evidence after half the freshness window (10 minutes for AIS, 5 for ADS-B), or a supported regional or baseline comparison with gaps.
* Limited is the ceiling for a fresher usable selection because coverage is partial and no independent confirmation is established. AIS expires after 20 minutes and ADS-B after 10. A verified empty aircraft selection is valid.

The half-window rule is a staging heuristic pending calibration. Levels describe support for a sampled count or comparison. They provide no probability, traffic estimate or threat score. See tests/staging-command.test.mjs and tests/staging-ais.browser.cjs.

## v3.6 STAGING — Personal Watch Areas (NW-URS-073)

Open Command Center → Personal Watch Areas. Choose the map centre or enter decimal coordinates, set a 5–200 km radius, name the area and save. The centre must be inside the Baltic AIS window. Coverage can end inside the circle. View map draws one circle. Reopen the dialog to hide it. Remove deletes that area and its local history after confirmation.

This version covers civil AIS only. It reuses the validated Fintraffic / Digitraffic Baltic selection at capture (CC BY 4.0, rounded and filtered). Great-circle distance uses a 6,371 km sphere with the boundary included. Map filters do not affect counts. A zero is zero matches in the selection. Missing or stale input has no current count. Show signed differences only for successive positive uncapped selections 5–15 minutes apart. Evidence Panel explains gaps, timing and selection limits. No alert, individual track, provider request or background service is added. Normal map navigation can load map tiles.

The browser key `nw.staging.watch.v1` holds up to eight names, centres and radii with up to 36 timestamps, counts and cap flags each. While staging runs, samples older than 24 hours are pruned on updates. Local data may persist on disk while closed. No backfill or cross-device sync. Failed writes fall back to memory. Use non-sensitive names on shared devices.

Verification uses tests/staging-watch.test.mjs and tests/staging-ais.browser.cjs with synthetic civil inputs, desktop and mobile layouts, circle display, deletion, storage shape and cache request counts.

## v3.7 STAGING — Watch Area Insights (NW-URS-074)

Open Watch Area Insights in Command Center or Personal Watch Areas. Choose Manage areas to create a circle. Current areas counts fresh validated selections, including capped samples and selections with no matches. Comparable and Withheld partition the saved areas for the chosen reference. Overlapping circles may contain the same positions, so no combined vessel count is shown.

Each chart uses its own vertical scale and a six-hour UTC time axis with up to 36 locally retained samples. Squares mark capped selections. Hollow circles mark uncapped selections with zero matches. Only consecutive positive uncapped points 5–15 minutes apart are connected. Expand Sample times & counts for exact values.

The signed change is the current selection minus the preceding count or the median of exactly three or six preceding counts. The six-sample median averages the two middle values after sorting. Missing current data, gaps, caps, zero matches or too few samples block the comparison. No skipping across gaps, interpolation, backfill, additional persistence or provider calls. Evidence Panel lists reference samples and limitations. Differences describe the selected counts only.

Verification uses tests/staging-watch.test.mjs and tests/staging-ais.browser.cjs with synthetic adjacent, capped and missing data on desktop and mobile.

## v3.8 STAGING — AIS Coverage & Data Quality (NW-URS-075)

Open AIS Coverage & Data Quality from Command Center or Maritime Dashboard. Eligible counts include all qualifying deduplicated civil AIS positions in the Baltic sample. The map still selects up to 300 before local type filters. The difference is the number omitted from the map sample. This ratio says nothing about total maritime traffic or receiver coverage.

The isolated staging collector adds seven anonymous `regionalV1` counts to each sample and its existing 36-entry history. Rounded positions enter the first matching display window in order (Öresund, Kattegat and west coast, Gulf of Bothnia, Gulf of Finland, Baltic proper, Central Sweden and Åland, remainder). The distinct map sampling windows and provider request policy are unchanged.

The UI validates lengths, nonnegative integers, sums and regional lower bounds from the selected rows. Full counts on capped snapshots require the new field. An uncapped older snapshot can supply all counts directly from validated rows. A signed regional change requires two adjacent versioned positive samples 5–15 minutes apart. Select a region to inspect timestamps, evidence and limitations. Only newly validated counts can enter the local regional baseline above the cap. Earlier capped entries remain gaps. No reconstruction of individual locations or personal circles. Map-based comparisons keep their existing limits.

Verification includes tests/ais-staging.test.mjs, tests/ais-runtime.cjs, tests/staging-ais.test.mjs, tests/staging-baseline.test.mjs and tests/staging-ais.browser.cjs. Deployment does not trigger a provider refresh. Allow two normal successful collections for the first regional differences.

## v3.9 STAGING — Regional Intelligence Dashboard (NW-URS-076)

Open Regional Intelligence Dashboard in Command Center or AIS Coverage & Data Quality. Choose one of seven civil AIS regions. Desktop shows sparklines and mobile uses a region selector. Read the selected chart's UTC range, exact sample counts and Evidence Panel before interpreting a review flag. Counts use the eligible regional aggregates before map selection.

The cache view plots up to six hours (36 entries) with a minimum one-hour axis. It compares the current count against the median of the latest three to six consecutive positive prior counts spaced 5–15 minutes apart. Invalid or unversioned history interrupts the series. Zero matches cannot support a comparison. The longer views use local history from the same UTC hour on prior dates, requiring at least 5 of 7, 15 of 30 or 45 of 90 days. Gaps remain unfilled. Earlier capped map samples cannot substitute for full regional counts.

The change is current minus median. An absolute change reaching the largest of 5, 25% of the median or three median absolute deviations, rounded up, prompts review. This is a sample comparison with partial receiver coverage. It establishes no threat, intent or change in actual traffic. No new data calls, storage or collector changes.

Verification uses tests/staging-ais.test.mjs, tests/staging-baseline.test.mjs and tests/staging-ais.browser.cjs.

## v4.0 STAGING — Intelligence Briefing Center (NW-URS-077)

Open Command Center → Intelligence Briefing Center. Opening or choosing Refresh report captures a new UTC snapshot from existing validated app state. The open report is frozen, including its evidence and export. Refreshing the report starts no provider calls. No new archive or browser storage is created.

Regional counts cover all eligible civil AIS selections before the map limit. Review flags appear first, using the same median and review threshold as the regional dashboard. Personal watch areas use adjacent map selections only. Capped, missing, stale or zero-match circle inputs cannot establish changes. Overlapping areas are never summed. Expand Evidence & confidence for current and reference times, counts and confidence. Unknown data never establishes inactivity. Test layers stay outside the briefing.

Export TXT downloads a local text file. Print / Save PDF uses a separate print view with the same snapshot. Both include aggregate AIS findings, evidence, uncertainty, source, transformation and CC BY 4.0 attribution. Air observations remain on screen under the existing cache policy. Area exports default off. Explicit inclusion uses report-local numbers and omits names, coordinates and radii. Counts and times may still be sensitive. Review before sharing. No raw tracks, identifiers, private notes or credentials are required.

Verification uses tests/staging-briefing.test.mjs and tests/staging-ais.browser.cjs with synthetic civil samples, two local areas and downloaded text. Set IB_SCREEN to a temporary output directory with trailing slash to capture desktop print output and desktop/mobile screenshots during the local browser suite.

### v4.1 · Beta readiness and operational stability

Only the staging packager substitutes the Strategic Review page. It reads the dated publication index with the same validation as the dashboard. The live strategic feed stays paused. A missing index yields unknown coverage. Search counts reflect indexed documents only. No production feed, Worker override or new CSP destination is needed.

Command Center compares eligible civil AIS counts before map selection when matching regional aggregates pass validation. It uses the same short series and thresholds as Regional Intelligence. Three to six contiguous prior counts at 5–15 minute intervals are required. The 300-position limit still applies to the map and watch areas. A numbered marker groups nearby selected positions below zoom 8 when more than 20 positions are visible. It does not represent an individual observation.

Use fictional areas for testing. A failed persistent removal retains the entry with an explicit warning. Beta guide & feedback exports the build, topic and typed comment as a local text file. Review it before manual sharing. There is no automatic delivery or new access control. Confirm access restrictions, provider terms and stable feeds separately before inviting external testers.

Run node --test tests/staging-command.test.mjs and run tests/staging-beta.browser.cjs with Node, Playwright, CHROMIUM_PATH and a fresh staging build directory as the first argument. The browser test intercepts network traffic and uses synthetic AIS fixtures.

### v4.2 · Closed beta gate

The staging UI workflow runs cloudflare/beta-staging.mjs before all static assets on nordicwatch-staging-51. Anonymous users can reach only the access pages and a cache retirement script. The owner setup page is available only while unconfigured. No preview URLs. This boundary excludes the independently hosted AIS and ADS-B services, public source repository, old downloads and local reports. No live data or production configuration changes are part of this release.

1. Open /beta/setup on the staging origin. Generate a random 256-bit owner code locally. Save it in a password manager. Set BETA_OWNER as an encrypted secret in this Worker only and deploy the secret. No default credentials exist. Never put codes in git, URLs, tickets or chat.
2. Sign in at /beta/login with the owner code. Open /beta/account to reveal a single tester code for each slot 01–10. Send each privately to only one person after approval. Codes are bearer credentials. They do not verify identity or limit concurrent devices. No invitation messages are sent automatically.
3. Disable a slot by setting its encrypted Worker secret BETA_SLOT_01 through BETA_SLOT_10 to off. To reissue, use a unique new random hexadecimal value in that slot secret and retrieve the new code via the owner page. Never delete an override to reactivate a slot as this would restore its original code. BETA_OWNER rotation invalidates every session and code. Use encrypted secrets so staging redeploys retain overrides.
4. Sign out via Beta account. Host-only HTTPS sessions expire after eight hours. Sign-out clears this browser cookie. Rotate a slot for server-side revocation. Check active tabs on visibility changes and every two minutes. Use a private browser profile on shared devices. The old staging cache is cleared when its service worker updates online. Previously saved data cannot be remotely revoked.
5. Keep the Worker gate when reverting application changes. To pause all access remove BETA_OWNER and deploy the change. Never redeploy the former assets-only workflow as a rollback. Use a fresh secret on reopening.

Run node --test tests/beta-staging.test.mjs. Run tests/beta-runtime.cjs with the built staging directory and Miniflare from the pinned staging CLI on NODE_PATH. Use disposable synthetic credentials only. The deployment check verifies anonymous denial and revision headers without any login secrets. After setup confirm authenticated app access with the owner and one tester, logout and revocation before opening the beta.

## v4.3 · ADS-B recovery and stability

PR #51 only. The existing five-minute staging job allows one request per eligible run.
If cron arrives up to two seconds early, it waits and checks the deadline again.
All other early runs skip. A 22-second timeout covers fetch and body read.
Network, timeout, response, invalid payload, authentication, rate limit and KV
failures remain distinct. The next eligible run recovers automatically. Never
clear a gate to test recovery. Existing provider, daily and authentication
deadlines still take precedence. No manual or browser request triggers collection.

System Health → Check cache health reads the latest /health totals. A successful
/mil includes totals as of snapshot creation to keep the one-read fast path.
KV propagation can briefly produce different results. A failed /mil is missing
data. A valid empty sample only describes the selected feed. Expired samples
leave the map after the existing freshness limit of 600 seconds.

Up to 864 timestamp, outcome and HTTP status tuples share the existing gate
write. The visible window is 72 hours, independent of the 24-hour quota meter.
Gate TTL includes 72 hours beyond the deadline. The summary counts persisted
attempts, failures, successes, transitions from failure to success and intervals
over ten minutes including pauses. It shows the last six attempts. A failed
gate write or a missed cron can leave gaps. These counts cannot establish uptime.
A fresh snapshot may coexist with a failed subsequent fetch. No extra collection
or KV writes are used for telemetry. A verified daily quota requires DAY and
a positive provider limit.

Staging collector code d4d2366 was published on 2026-12-16. The deployment
verified the inherited bindings and unchanged five-minute schedule. The single-use
release workflow has been removed. The beta gate is independent. A protected
asset returning 401 only verifies anonymous denial. Verify /beta/login separately
(200 when ready, 503 during owner setup). The UI workflow checks both states.

### Staging flight trail controls

The protected staging build enables opt-in trails in the current tab. The
unbuilt legacy preview keeps its disabled controls. Selecting Pattern labels
also enables trails. The only active window is ten minutes, matching the
staging freshness ceiling. At most three samples per aircraft are held in
memory and cleared on opt-out, page exit, missing aircraft or failed data.
Repeated cache timestamps do not add points. No extra requests, stored tracks,
alerts, scores or exports are enabled. Dashes connect observations and cannot
establish an actual route. Labels describe reported position changes with the
sample count and elapsed time. They do not infer intent or flight manoeuvres.
Validate the built site with tests/staging-map.browser.cjs using local fixtures.

### v4.4 · Intelligence Validation & Evidence Review

Command Center → Evidence Review opens a staging-only dialog. Choose one
review question or start all eight. These are unverified prompts. The app
never inserts them, the examples or analyst notes into observation history,
reports, anomaly counts, maps or scores. Stored bulletin title matches are
context only. The existing curated file uses same-origin beta authentication.
There is no new external collector, background job, notification or API key.

The 24-hour review window starts on activation. Each tab keeps its own
sessionStorage list, up to 30 references per topic. Use a private browser
and close the tab after review. Local notes can survive reloads, sign-out
and session restoration. Never enter private material. Remove a review to
delete its notes. The clock locks edits after 24 hours even if the tab was
asleep. Reopening shows the closing state and gaps. Removing and restarting
begins a separate window. Publication dates, origin labels, source categories
and links are manual. Equivalent origin names count once after trimming and
case folding. A named origin is not proof of independence. Confirmations and
denials are reported claims. A single video cannot prove a basing change.
The staging build strips proximity bonuses and eligibility from the special
mission model. Co-visibility alone never proves coordination or repositioning.

GNSS is an isolated manual calculator. The demo layer and news mentions
supply no measurements. Use consecutive completed UTC days with 24 hours of
coverage, consistent scope and method, and at least 100 observations per day.
The minimum is a conservative beta setting, not a significance test. Missing
or invalid counts have no rate. Partial or small samples may show proportions
but get no comparison. Valid differences are descriptive percentage points
only. No escalation or threat alert is generated.

Regression coverage lives in tests/staging-review.test.js and
tests/staging-beta.browser.cjs. Only synthetic examples exercise the lab.

### v4.5 · Automated Evidence Collection

Only the separate nordicwatch-evidence-staging Worker collects evidence.
The static news index remains separate. No changes to the aircraft, AIS or
production services. This release adds two permitted metadata streams.
Terms and successful sample retrievals were checked 17 December 2026.

* [Written questions](https://data.riksdagen.se/dokumentlista/?doktyp=fr&sort=datum&sortorder=desc&utformat=json&sz=80)
  from the Swedish Parliament. Källa: Sveriges riksdag. The
  [open data terms](https://www.riksdagen.se/sv/dokument-och-lagar/riksdagens-oppna-data/anvandarstod/anvandningsvillkor/)
  allow reuse and redistribution with attribution. NordicWatch is independent.
* [Press Corner](https://ec.europa.eu/commission/presscorner/api/rss?language=en&pagesize=100)
  © European Union, European Commission. [Legal notice](https://commission.europa.eu/legal-notice_en)
  and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for EU-owned content
  unless otherwise marked. Only Commission press release identifiers (ip)
  under the Commission copyright marker are eligible. Skip joint releases,
  other document classes and detected rights exceptions. No attachments,
  images, logos, body text or third-party feeds. This permission does not
  automatically extend to the content of linked pages. Recheck terms before
  expanding scope or if the provider changes rights or feed format.

Retain only the latest accepted set of IDs, titles with normalized spacing
and publication dates (Swedish calendar day or UTC timestamp) per source.
Inspect at most 80 and 100 input records respectively. The public cache
serves metadata and diagnostics only. No user account data, topics, source
notes or requests for custom URLs. The UI builds links from validated IDs.
Title matching runs in the tab against the selected questions. It includes
dated context outside the 24-hour review period. The current snapshot is
not an archive. Publication only is the default when importing a candidate.
Manual review is required. No derived event, observation, score or alert.

The first read of /health or /publications arms the SQLite Durable Object.
Its alarm schedules the next run before reading either feed, approximately
hourly. A persisted reservation prevents immediate retries. Respect longer
Retry-After windows and pause 24 hours on 429 without usable guidance.
Reads never force an upstream refresh. Check /health for status, HTTP result,
attempts and last success separately per source. After failure the old sample
is labelled and excluded from import. Mark stale after two hours and hide
after 24 hours. Old rows remain in storage until replaced. An empty or invalid
provider response is a coverage gap. No matches does not establish inactivity.
Open Command Center → Evidence Review → Browse publications to search the
cache. Visible review dialogs read the shared cache at most every five minutes.
Pausing a source in Licenses affects local evidence display only.

Test with tests/evidence-staging.test.mjs, tests/evidence-runtime.cjs,
tests/staging-review.test.js and tests/staging-beta.browser.cjs. The runtime
fixture uses local SQLite with intercepted outbound traffic.

### GlobalEye · independent procurement milestones

In Evidence Review select GlobalEye and start a 24 h review. The ninth topic
is an analyst worksheet in the current tab. The same dated reference can
support separate entries for different steps. Use Planned with an optional
target year for future steps. The publication date is independent of that year.
A title match cannot complete a step. Only a manual official confirmation
for the exact step yields reported completion, subject to source review.
A contrary official entry on that same step produces a conflict. There is no
cross-step inference, calendar-driven promotion or aggregate readiness flag.

The validation lab illustrates a potential earlier signature, planned 2026
payment, planned 2028 training and access to Swedish aircraft, expected 2031
Dutch delivery and a proposed three-plus-one fleet. These are scenario inputs,
not independently verified records. No extra collection, persistent programme
database or new source authorisation is included.

### v4.6 · Beta User Management

Use Command Center → Beta account → Tester management as owner. This replaces
the routine per-slot Cloudflare setup in v4.2. The owner secret stays unchanged.
The TESTERS binding on nordicwatch-staging-51 uses one SQLite-backed Durable
Object with ten fixed slots. Keep the existing namespace and migration history
across deploys. Never roll back to a gate that ignores the directory, as that
could restore revoked legacy codes.

1. Check your previous allocation records. Unassigned means no contact is on
   file. An older code can still work. Existing BETA_SLOT overrides remain
   authoritative, including off. Use Show individual code for an enabled legacy
   slot without changing its code.
2. Select Add tester, enter email and optionally a name. Save and prepare the
   invitation. A new address revokes prior access immediately, even before
   sending. Editing only the name preserves the code. Review the recipient,
   select Open email draft and send privately in your mail app. Alternatively
   copy the text into a private email. The mailto handler and mail service
   receive the personal code. Use a trusted device and client. Never post
   invitations in chat or issue trackers. No mail delivery tracking or address
   verification is performed. Anyone holding a code can use it.
3. Reopen Email invitation to resend. Last login records successful sign-in
   from v4.6 onwards in UTC. It cannot confirm delivery or personal identity.
   Disable, reactivate or reset to invalidate an old code and its sessions.
   Reactivation issues a new code. Server access ends at the next request.
   Already downloaded data remains on the device.
4. Remove testers when participation ends. Removal clears the current email,
   name and login timestamp, retaining a disabled slot with a random generation
   and revision. Cloudflare recovery history and email copies may persist.
   No plaintext codes are stored in the directory. Every authenticated tester
   request checks storage and incurs staging usage. Storage failure blocks
   tester access. No provider, production or shared application data is needed.

Verify locally using tests/beta-staging.test.mjs, tests/beta-login.browser.cjs,
tests/staging-beta.browser.cjs and tests/beta-runtime.cjs with synthetic data.

### v4.7 · Self-service web beta (staging only)

Share the staging /beta/apply URL. Existing codes and the owner sign-in still work.
Open Testers → Awaiting email verification. Prepare the verification draft, send
it privately to the listed address and mark it as sent. The applicant opens the
link and presses Continue. Only then can the owner select a confirmed unused
slot in Pending approval. Approve revokes any previous access on that slot and
prepares a separate invitation. Reject removes the application. Do not assign
a contact manually as a shortcut for the verified queue.

Verification and initial invitation links expire in 24 hours. /beta/request
issues 15-minute links for enabled contacts. Check Link requests for manual
delivery. Reopening a draft does not extend its lifetime. Link fragments are
removed before confirmation and one successful POST consumes the ticket.
Remove or disable a contact to invalidate its pending links and sessions.
Beta account lets testers send feedback or leave. Leaving removes the tester's
contact and feedback and disables the slot. The owner can approve another
verified applicant into that empty slot. Local browser data and mail copies remain.

The existing SQLite Durable Object retains up to 48 applications and 24 feedback
items. Pending verified applications expire after seven days and feedback after
30 days. Expired records are filtered on read and pruned by an hourly alarm.
Keep the same TESTERS binding and migration history. Never expose the directory
as a public service. Avoid older releases that ignore revocation or pending links.

Manual delivery is the default. Optional automatic delivery uses a restricted
Resend sending key stored as the encrypted BETA_RESEND_KEY on the staging Worker
only. Verify the sender domain for beta@nordicwatch.eu and authorize processing
of recipient addresses and private links by the provider before enabling.
No key is required for manual delivery. Provider failures leave drafts available.
Provider acceptance is not a delivery receipt. Test with synthetic accounts in
tests/beta-staging.test.mjs, tests/beta-login.browser.cjs and tests/beta-runtime.cjs.

### v4.8 · Morning Brief

Open Reports → Morning Brief after the staging caches load. The report
uses the validated Nordic air selection (10 minutes) and eligible civil
AIS counts (20 minutes). The chart uses up to 18 consecutive aggregate
samples, spaced 5–15 minutes apart. Counts precede the map limit of 300.
Regional context uses simplified Natural Earth 1:50m country polygons
(public domain). The map does not indicate positions or coverage.

Official titles use the existing Evidence Review cache, shared across
both views with the same five-minute throttle and source permission
checks. Up to three topic matches from fresh samples are shown by
publication date outside the 24-hour evidence window. These are reading
suggestions only. Staging GDELT and event collection remain paused.
The rolling 24-hour section uses timed, supported records from the brief
selection and excludes sample metadata, positions, unknowns and fixtures.

The local archive retains the selected evidence, not the live supplement.
Save the generated report as PDF to retain the chart and publications.
Disable browser headers and footers in the print dialog.

### v4.9 · Morning Intelligence Brief

The /mil cache covers a limited ADSB.lol selection (54–71° N, 5–32° E).
At report time, check the validated cache and each estimated position time
against ten minutes. Empty, expired and unavailable samples have distinct
labels. No raw tracks enter the evidence archive.

The short AIS change compares endpoints of at least four consecutive
positive eligible counts, 5–15 minutes apart, up to 18 samples. Only use
the local seven-day reference if it matches the same sample timestamp and
total and has at least five prior same-hour UTC dates. The review threshold
is the largest of 5, 25% of the median or three median absolute deviations
(rounded up). Changes can reflect reception or selection.

The 24-hour panel separately labels timed official publications. Date-only
and indexed-only items cannot qualify on that basis. A title is not event
confirmation. No new upstream calls, scoring rules or alert changes.
Generate a fresh morning report for the full printable supplement.
Print uses a named A4 page with internal margins. Large tables can continue
onto subsequent pages with repeated headings.

### v5.0 · Publication coverage and context

Morning Intelligence Brief and Evidence Review share five feeds. The
curated static index remains separate. Only validated metadata is used.
On 18 December 2026 the following public feeds and reuse conditions were checked.

* [Swedish government bills](https://data.riksdagen.se/dokumentlista/?doktyp=prop&sort=datum&sortorder=desc&utformat=json&sz=40)
  use the same [Swedish Parliament terms](https://www.riksdagen.se/sv/dokument-och-lagar/riksdagens-oppna-data/anvandarstod/anvandningsvillkor/)
  as written questions. Exclude undated annexes.
* [Stortinget](https://data.stortinget.no/eksport/saker?sesjonid=2026-2027&format=json)
  supplies short titles and local update days from the 2026–27 session.
  [NLOD terms](https://data.stortinget.no/om-datatjenesten/bruksvilkar/).
  Review session ID before the next parliamentary year. Keep at most 100.
* [Council of the EU](https://www.consilium.europa.eu/en/rss/pressreleases.ashx)
  supplies original titles and dates from official permalinks. Attribute the
  Council and preserve meaning per [copyright terms](https://www.consilium.europa.eu/en/about-site/copyright/).
  Exclude joint statements, markup and third-party material.

The 24-hour panel accepts exact publication times only. The additional
reading list shows up to three distinct titles from different publishers
over seven days. Totals count matching metadata records, not independent
events. Source checks remain hourly. Stale or failed feeds are excluded
from brief selections. Review can inspect labelled previous samples for
up to a day. Existing license switches apply independently per feed.
No activation of GDELT or production services.

AIS percentages describe changes in eligible sample counts. The 7, 30 and
90 day local baselines need 5, 15 and 45 comparable dates respectively,
at the same UTC hour. A dash indicates no matches with uncertain coverage.

### v5.1 · Shared civil AIS baseline

The existing staging AIS cron runs every ten minutes with no browser open.
The same SQLite Durable Object retains the latest successful eligible sample
per UTC hour for today and the previous 90 UTC dates (at most 2,184 slots).
It seeds from validated entries in the existing 36-sample aggregate history.
Gaps stay missing. A newer valid point replaces the prior point in its hour.
The table contains the slot, timestamp and seven pre-limit civil counts only.
No extra upstream requests or new secrets are needed.

Read /health for baseline.hours, first and last. The /ais response includes
only the matching UTC hour for a fresh current sample. The UI validates
the latest time and all seven counts before using the series. Central
measurements take precedence over local ones for the same hour. Browser
history fills missing hours and stays local. Open Historical Baseline for
storage status. An hourly sample count is not a count of comparable days.
Test the scheduler without an initial read using NW_CRON_FIRST=1 with
tests/ais-runtime.cjs and the pinned staging CLI dependencies.

Morning briefs save sample timestamps for comparison with the previous
morning brief in this browser. Ages are measured at generation time.
Use SV or EN in Executive Summary before printing. Source titles remain
in their original language. Matching long headlines or numbered Russian
sanctions packages can share related links across publishers within 48 h.
Grouping is for reading only and does not increase evidence scores.

### v5.2 Geographic Insights

Official feeds reads the same permission-filtered publications cache as Review.
Country labels count documents whose titles explicitly name the country, once per
document and country. Publisher location and event location are not inferred.
Only five complete fresh samples support a zero or delta. With incomplete data
positive counts are lower bounds. Saved briefs retain their original selection.

The staging EvidenceIndex alarm keeps the latest complete sample per UTC day
for today and the preceding 90 days under geo-daily-v1. The upgrade seeds from
the existing cache. Only time, feed sizes and eight counts are retained there.
The 7/30/90 day controls compare rolling snapshots on exact dates, not cumulative
publication volumes. Missing dates stay blank. No backfill or scoring changes.

### v5.3 Regional press

Geographic Insights opens on Strategic Relevance. This view filters the
preceding 24 hours of available RSS samples by explicit headline terms.
News Coverage includes general news. Both group by publisher country.
Country Mentions groups the same regional sample by literal country names.
The five official sources and local briefs remain independent tabs and
retain their original baselines. No regional data enters risk scoring.

The EvidenceIndex alarm checks each fixed feed at most hourly. Deduplication
uses canonical links and case-normalized titles per publisher. Syndicated
coverage across publishers can count more than once. Samples may be shorter
than a full day. An unavailable publisher blocks that country's source
comparison and all regional mention deltas. Only counts enter regional-v1
history. No event location, full coverage or independent confirmation implied.

SVT, Aftenposten, Yle, Copenhagen Post, RÚV, ERR, LSM and LRT remain under
review for wider use. Free staging uses derived topics, country codes, times
and direct links only. No article copy, images or RSS descriptions displayed.
See https://yle.fi/aihe/a/20-10008076 for Yle restrictions including paid
services and advertising. Tab pauses do not change the central collector.

### v5.4 Morning Brief

The live morning report reads the existing publications cache once for both
official and regional selections. Strategic News uses Geographic Insights'
regional strategic filter at the report timestamp. Country means publisher
country. Optional dictionary labels after the dash derive from URL terms
and never influence selection. The summary counts articles, not events.
Show the latest per publisher country first, with remaining links available
on expansion and in print. As with official publications, save the PDF for
a historical copy. No regional feed payload is written to the local archive.
