# Phase 3D — Dedicated staging hostname and callback addendum
**Date:** 2026-12-27  
**Baseline:** 99650f6e151f2e56e64b19631a212aa5ee4ef0cf  
**Disposition:** Owner-approved staging origin / callback saved / deployment remains BLOCKED; public release NO_GO.

The owner approved https://beta-staging.nordicwatch.eu as the dedicated staging origin. Observed in the authenticated provider consoles:

| Control | Observed result |
|---|---|
| DNS zone | nordicwatch.eu is active in the owner's Cloudflare account. The DNS list showed nine records, no beta-staging or wildcard record. |
| Worker route inventory | The sole route shown in the zone was nordicwatch.eu/* targeting the existing coming-soon Worker. No staging route or custom domain created, and no existing route modified. |
| Worker inventory | 16 existing Workers/Pages entries inspected, none of the three proposed beta gateway, identity or private app Worker names found. |
| Auth0 | Dedicated EU-2 staging Regular Web Application was updated with exactly https://beta-staging.nordicwatch.eu/auth/callback. Dashboard confirmed successful save. No wildcard, production redirect, logout URL, CORS web origin, or cross-origin authentication enabled. |
| Deployment | Cloudflare offered Git repository deployment, but the GitHub account is not connected in the inspected creation flow. No new integration granted, no deployment started, and no Worker or DNS record created. |
| D1 | Phase 3D confirmed both isolated D1 schemas have no default Wrangler migration ledger. Restore/reconciliation has not been performed. |

The approved hostname is not yet a live website or authenticated endpoint. Keep provider callback and staging Worker flags isolated; no public preview, signup, data feeds or production deployment. Do not select all repositories or grant broad privileges. Next operator decision: approve a Cloudflare Workers Builds GitHub integration limited to the NordicWatch repository (review exact requested permissions and branch-specific build settings before deployment), or run scoped Wrangler from an approved workstation. Reconcile D1 migration state with a genuine empty-schema/migration-managed procedure before deployment, configure protected Worker secrets privately, and run the disabled gateway and direct-origin checks before controlled access. No secrets or resource IDs committed. Existing qualification evidence and all open SAT/release gates remain unchanged.
