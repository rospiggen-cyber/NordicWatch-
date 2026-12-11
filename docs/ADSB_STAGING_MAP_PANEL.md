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
5. The first distinct snapshot shows **Not yet measured**. On a subsequent distinct `snapshotAt`, the card shows the visible count delta and identity changes. Re-reading the **same snapshot** every 30 s must **not** create a new delta.
6. When the source is stale (>600 seconds), malformed or unavailable, the panel and map must show degraded/unavailable, never a zero-activity conclusion. No direct browser call to ADSB.lol is used in this mode and there is no fallback to another source.
7. No staging flight data is saved into the app's long-term browser aircraft history, used to generate aircraft alerts, or used to update stored coast-guard tracks.
8. Staging cached observations must be labelled `live: false` and **not** presented as real-time radar. Source: ADSB.lol, ODbL 1.0; check applicable redistribution terms.

## Test protocol
Run:
```bash
node --check adsb-staging-panel.js
node --test tests/adsb-staging-panel.test.js tests/aircraft-classifier.test.js
```

The feature PR CI includes the same checks. This only tests local formatting, role classification, snapshot comparison and mode selection, not the live Cloudflare Worker.

## Notes
The staging panel tracks delta only while the page remains open. On reload, it restarts the baseline. The count measures aircraft **visible to the ADS-B receiver network**, not the total number of military aircraft in the air or military alert status. Missing aircraft can mean lost coverage or transponder inactivity.
