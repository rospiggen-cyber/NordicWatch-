# Phase 3E — EU v2 D1 provisioning addendum

Date: 2026-12-27 · Baseline: 664cc6fbb0dc0c31e6cf3992f77120fd59441b5e
Owner approved creating two additional EU D1 databases, preserving the existing pair, with future staging use conditional on qualification.

## Executed on Cloudflare

| Resource | Jurisdiction (verified Settings) | Region | Read replication | User schema objects |
|---|---|---|---|---|
| nordicwatch-beta-staging-v2 | The European Union | Eastern Europe | Disabled | 0 |
| nordicwatch-identity-staging-v2 | The European Union | Eastern Europe | Disabled | 0 |

Creation used explicit EU jurisdiction, not merely a location hint. Both distinct new database UUIDs were observed in the dashboard and are intentionally not committed. Read-only console query on each: `SELECT count(*) AS user_schema_objects FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*';` Result zero, including any D1 migration ledger. Normalized blank evidence from these aggregate results matches the offline verifier for each database; provider identity and actual evidence require operator review. No schema writes performed. Final Cloudflare inventory displayed exactly four databases, including both original named databases. No operation was performed against the original databases in this provisioning turn. Dashboard D1 billable usage showed $0.00 at inspection; no plan upgrade authorized or undertaken. No promise of zero future usage costs.

## Updated local configuration

The Phase 3D manifest examples are historical and superseded by this addendum. The revised generator accepts only databaseGeneration=2 and requires all four independently verified UUIDs to be distinct. The retired IDs are input-only comparison values, excluded from generated configs. This guard detects accidental reuse when the operator supplies correct IDs; it does not authenticate Cloudflare resource mappings. Verify each name-to-ID association independently in the dashboard immediately before any execution.

Migration-only input format (placeholder values only, stored outside Git):
```json
{
  "accountId": "<verified account ID>",
  "betaDatabaseId": "<verified beta v2 UUID>",
  "identityDatabaseId": "<verified identity v2 UUID>",
  "retiredBetaDatabaseId": "<original beta UUID>",
  "retiredIdentityDatabaseId": "<original identity UUID>",
  "databaseGeneration": 2,
  "changeTicket": "<approved restricted ticket>",
  "resourceInventoryVerified": false,
  "blankSchemaVerified": false
}
```
Only set attestations true after current independent evidence and owner/operator review. Run on a reviewed checkout:
```sh
node tools/prepare-public-beta-staging.mjs --migration-only /private/operator.json /private/new-migration-config
```
Outputs two distinct private config files with one v2 binding each, migration directories, no Worker main/assets/services/routes, no credentials. It does NOT run Wrangler, DDL, or deploy. Confirm installed supported Wrangler version and exact target account, config, UUID and migration filenames before execution. Capture pre-migration recovery references; run read-only blank verification again. With authorized D1-only operator access, use ordinary Wrangler D1 migrations list/apply in sequence for identity 0001 and beta 0001–0003; verify actual ledger, exact schema, zero user data and closed signup with Phase 3E verifier. No manual ledger fabrication. Do not execute against either original database.

For subsequent private Worker configuration, remove the blankSchemaVerified field from the operator manifest, add publicOrigin, oidcIssuer, oidcClientId and migrationReconciled (initially false until proven). Generator still rejects unreconciled migrations. No secrets in manifests, no automatic deploy, no public previews. All deployment credentials and branch-scoped build setup still require separate review. Do not use prior generated config or unmodified historical .toml.example database names for actual deployment.

## Qualification

Local retained source snapshot regression: 388/388 (72 beta + 316 legacy), 21 checks. Two added tests verify generation/retired-ID/manifest guards and isolated migration-only output. Live creation and blank-state verification: PASS. Recovery bookmark capture and actual Wrangler execution environment/access: OPEN. Migration-managed ledger, actual Worker deployment and end-to-end live SAT: NOT RUN. Production release: NO GO.

No actual recovery, schema application, Worker binding, secret issuance, deployment, hostname change, public signup or production change performed.
