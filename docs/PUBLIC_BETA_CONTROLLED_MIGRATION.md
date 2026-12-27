# Controlled D1 migration — staging v2 qualification design

Date: 2026-12-27 · Owner decision: D1 Write authorization approved for same-day temporary credential, protected GitHub Environment only, revoke after execution. Previous approved v2 database creation is documented in Phase 3E V2.
Repository visibility independently verified: PUBLIC. Never commit or publish token, account/DB UUID, recovery bookmark, raw REST/SQL/Wrangler output, or operator manifest.

## Actual runner setup
GitHub Environment `nordicwatch-d1-staging-v2-migration` created separately from github-pages; exact branch rule `codex/public-beta-phase1-access`, owner as required reviewer, admin bypass disabled. Self-review remains allowed because this is an owner-operated repository; owner review is not independent QA. No change to repository visibility or main.
Cloudflare account API token UI reviewed: D1 Write only, entire account, all IP addresses, expires 27 December 2026 UTC. D1-specific resource restriction unavailable. Owner approved the risk: credential can technically affect all four D1 resources, though the reviewed script only targets v2 IDs and validates provider metadata. No Worker or DNS permission. Transfer only to protected environment secrets and revoke immediately following run, including failed execution.

## Workflow
The exact development-branch push of `ops/public-beta-d1-migration.request.json` determines intent. Initial intent validate: no secrets/no remote calls, pinned official Wrangler 4.177.0 installed on ephemeral GitHub-hosted Ubuntu runner. Action versions pinned by commit SHA; npm transitive dependency resolution is not fully lockfile-pinned. Apply intent requires fresh trigger, same repository/branch, run attempt 1, exact current branch head, owner environment review, distinct v2/retired UUIDs and protected secrets. No automatic retry or production deploy; no pull_request or schedule triggers.

Runner validates four reviewed SQL blob hashes, exact provider name/UUID/EU jurisdiction, both blank schemas and pre-migration recovery bookmarks before applying anything. It captures a UTC recovery reference without logging raw bookmark. It checks each database again immediately before ordinary Wrangler remote migrations apply. It uses one binding and one explicit config per v2 DB. After each apply, query and compare exact schema, ordered migration names, initial row counts and closed settings. On any failure stop, remain HOLD; no automatic restore or retry. A partially migrated state requires separate investigation. Public workflow outputs only predetermined summary messages and timestamp, suppresses raw provider/Wrangler data. No raw artifacts.

## Manual cleanup
After run (including a controlled failure), revoke Cloudflare token and delete both GitHub environment secrets; verify UI status. Preserve redacted evidence in repository and independently inspect new D1s. Do not query or change old database contents. No production Worker deployment, DNS activation, registration opening or SAT acceptance in this migration change.
