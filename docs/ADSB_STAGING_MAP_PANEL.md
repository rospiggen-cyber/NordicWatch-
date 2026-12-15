# NordicWatch – ADS-B staging overlay (opt-in)

**Scope:** Browser-only staging preview. Do not merge to `main` or change production until reviewed.

## Existing system and what this adds
The public NordicWatch PWA already uses `aircraft-classifier.js`, and its default `loadMilitary()` still queries the existing public proxy / fallback. This change introduces an **explicit** `?adsbStaging=1` mode that substitutes the recently verified Cloudflare **cached** ADSB.lol staging endpoint for the air feed and adds an Air Activity Snapshot card in the sidebar. The normal page without this query parameter uses precisely the previous air feed path.

Staging endpoint: `https://nordicwatch-adsb-cache-staging.rospiggen.workers.dev/mil`

## Preview / acceptance criteria
1. Keep this pull request unmerged until a staging test environment is available.
2. With the opt-in flag, open `index.html?adsbStaging=1` **from a staging preview of this branch**. Without that flag the existing feed must remain unchanged.
3. The sidebar card should report military count, type/role counts (e.g. Transport), observation timestamp and age, and explicit coverage limits.
4. The central `NordicWatchAircraft.classifyAircraft()` is reused for every object; the panel does not invent roles based on operator or flight route.
5. The first distinct snapshot shows **Not yet measured** unless previous device-local history exists. On a subsequent distinct `snapshotAt`, the card shows the visible count delta and identity changes. Re-reading the **same snapshot** every 30 s must **not** create a new delta or a storage write.
6. When the source is stale (>600 seconds), malformed or unavailable, the panel and map must show degraded/unavailable, never a zero-activity conclusion. No direct browser call to ADSB.lol is used in this mode and there is no fallback to another source.
7. No staging flight data is saved into the **production** aircraft history, used to generate aircraft alerts, or used to update stored coast-guard tracks. A separate, clearly identified staging history key persists **compact summary counts and public ICAO identities only**, locally on this browser.
8. Staging cached observations must be labelled `live: false` and **not** presented as real-time radar. Source: ADSB.lol, ODbL 1.0; check applicable redistribution terms.
9. Staging mode visibly displays `v1.2 · ADS-B STAGING` and experimental indicators. We do **not** call it v2.0 until the correlation capability is separately evaluated.
10. A local rolling 24-hour history contains **up to 300 distinct snapshots**. It survives refresh on the same origin/device if browser storage is enabled, and falls back to in-session history when storage is disabled/full. Each sample stores only snapshot time, counts, role counts and bounded visible aircraft identities — **not tracks** or full upstream JSON.
11. History summarizes the available ADS-B network coverage: observed minimum/maximum/mean of visible military aircraft. Missing intervals are not treated as zeros. If the browser was closed there is no backfill; full 24-hour visibility is not implied by the window label.
12. A recent-hour vs previous-hour mean is shown **only** if both hours have at least six observations spanning at least 30 minutes. Sparse data show *Collecting baseline*.
13. A multi-role candidate requires **repeated co-visibility in two adjacent snapshots** (<=15 minutes apart) of at least two special-mission roles. It remains observation-only; wide-area role co-visibility is **NOT** a coordinated air package and must not trigger an operational alert.
14. Out-of-order or >10-minute-old staging snapshots fail closed; existing local history remains intact and no fresh activity claim is made.

## Test protocol
Run:
```bash
node --check adsb-staging-panel.js
node --test tests/adsb-staging-panel.test.js tests/aircraft-classifier.test.js
```

The feature PR CI includes the same checks. This only tests local formatting, role classification, snapshot comparison and mode selection, not the live Cloudflare Worker.

## Notes
The staging panel restores its local history on reload when storage is available. The history is **device- and browser-origin-specific** (for example `127.0.0.1:8001`) and does not synchronize across users or devices. No additional KV writes or scheduled upstream requests are added to the existing Cloudflare collector. The count measures aircraft **visible to the ADS-B receiver network**, not the total number of military aircraft in the air or military alert status. Missing aircraft can mean lost coverage or transponder inactivity. This is a staged proof of concept; a server-side historical store requires a separately reviewed architecture and quota/licensing assessment.

## Coarse geographic context and cautious correlations (December 11)

A second opt-in card, **Kaliningrad Intelligence · Regional Context**, groups military ADS-B observations into **four coarse, non-overlapping assignments**: Kaliningrad/Baltijsk, Gotland/Central Baltic, Gulf of Finland, and High North (partial coverage). A plane can belong to **at most one** zone; a plane outside these circles appears only in the outside count. Circle boundaries are analytical approximations, not national borders, ADIZ or controlled airspace.

- For each zone the display shows visible military track count, centrally classified roles, and the change from the previous *distinct* snapshot.
- It saves a separate device-local history key `NORDICWATCH_ADSB_STAGING_GEO_HISTORY_V1` with at most 300 observations in the last 24 hours. Stores snapshot time, aggregate role counts, coarse zone counts, and at most 20 short pair identifiers per zone **without raw locations, altitude, route or whole upstream payload**. An open page gathers samples; none are backfilled after a page is closed.
- The **measured reference** uses only previous snapshots from at most the last six hours. It requires at least 12 distinct samples, at least 60 minutes of observed spread and no gap longer than 20 minutes. If this evidence is missing, display **insufficient baseline** instead of inventing a normal activity level.
- A strictly descriptive `VISIBLE_COUNT_ABOVE_REFERENCE` state requires at least three currently visible aircraft, an increase of at least two above the measured average, and at least twice the measured reference (floored at one). It is **not an incident alert**, escalation, threat assessment or mobilization estimate.
- A **repeated proximity candidate** requires two aircraft with distinct special-mission roles within 100 km of one another in **two consecutive cached snapshots** within 15 minutes, with the same ICAO hex identities in both snapshots. It is not proof of tasking, communication, mutual support, or coordinated "air package".
- `/mil` data remain **cached, partial-coverage observations**. Absence of visible tracks is never absence of military operations, and missing snapshots are never inserted as zeroes. A stale/invalid or out-of-order cache response fails closed.
- No new third-party fetches, no API credentials in the browser, **no alert notifications**, no change to default production path or to NordicWatch's long-term production flight history. The feature remains under `?adsbStaging=1`.

### Acceptance tests

```bash
node --check adsb-staging-geo.js
node --test tests/adsb-staging-geo.test.js tests/adsb-staging-panel.test.js tests/aircraft-classifier.test.js
```

Open the current branch via a **local HTTP server**, not as a `file:` URL, and use `?adsbStaging=1`. The two staging cards should both be visible. Check zone sums never exceed the number of military tracks; re-reading the same cached snapshot should not add history. With limited observation history the card must say **Reference: insufficient time coverage**, not "normal". Inspect recovery from stale `/mil` and the default production page **without** the query flag before approving a merge.

## Scan Cards – semantic staging UI (December 14)

**NW-URS-UX-001:** NordicWatch shall distinguish observed data, reported events, measured baseline deviations, analytical assessments and threat assessments. Elevated observed activity shall not automatically be presented as an elevated threat.

Acceptance criteria:
- With `?adsbStaging=1`, all ten scan cards show count, baseline state, coverage, confidence, source status and "Threat: Not assessed". Legacy 0–100 scores and score-based red/yellow borders are absent from this view and its detail introduction.
- Legacy internal scoring is unchanged. No "Elevated vs baseline" label is derived from it. Until comparable measured baseline data and confidence logic are separately validated, these fields display "Baseline not established" / "Baseline not assessed" and "Not assessed".
- Verified zero aircraft is distinct from an unavailable or unchecked feed. An unavailable air source displays "No verified current count"; mixed-source collectors may display retained evidence explicitly as such.
- Source status is not sensor coverage; mixed collectors with some available records do not imply all sources are operational.
- No new upstream fetches, alerts or production release. The normal view without the staging flag retains its existing renderer.
- Run the staging panel test suite and verify layout and detail drawer in a browser at desktop and mobile widths.

## Development baseline

See [PR #51 regression results and requirement mapping](STAGING_BASELINE.md) for tested revisions, browser fixtures, Source Health codes, cooldown behavior, and remaining acceptance checks.
