# Phase 3D — GitHub integration qualification addendum

Date: 2026-12-27
Status: Integration verified; deployment HOLD
Scope: Public Beta staging only
Target hostname: beta-staging.nordicwatch.eu
Development branch: codex/public-beta-phase1-access
Qualified pre-addendum branch head: 6dd1f5dac82a90de60a575a1c7e87d915a0da3bf

## Executed checks

- Owner approved the Cloudflare GitHub App installation with Only select repositories and exactly NordicWatch- selected.
- GitHub installation and authorization completed; redirect returned to Cloudflare.
- Cloudflare repository import displayed the selected GitHub account and exactly one repository in the repository list: NordicWatch-.
- Installation permission screen disclosed read metadata and read/write administration, checks, code, deployments and pull requests. Scope is repository-level, not branch-level. The authorization screen also notes access to public repositories is read-only.
- Cloudflare account overview still displayed 16 Workers after installation.
- No Deploy action was taken; no new Worker, DNS route, public preview or production deployment was initiated.

## Deployment configuration findings

The repository import form defaulted to project name nordicwatch, deploy command npx wrangler deploy, preview command npx wrangler preview and enabled preview builds. Advanced settings displayed path, API token and variables but no visible branch selector. These defaults were not submitted. Do not initialize a build or deploy from this form until the development branch, unique staging Worker, explicit staging configuration, restricted credentials and disabled public previews are verified.

## Release gate

- GitHub repository connectivity: PASS.
- Branch-scoped deployment controls: NOT QUALIFIED.
- D1 migration-ledger reconciliation: OPEN (see prior Phase 3C/3D evidence). Do not apply a non-idempotent migration blindly or fabricate a ledger. Establish genuine migration-managed schema and verify before deployment.
- Staging hostname activation and end-to-end live SAT: NOT EXECUTED.
- Production changes: prohibited under this authorization.
- Phase 3D disposition: HOLD pending satisfactory resolution of the migration and deployment-control gates.

This addendum records dashboard observations, not an independent API audit or proof of a successful live build. No credentials or token values are recorded.
