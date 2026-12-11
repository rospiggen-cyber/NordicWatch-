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
