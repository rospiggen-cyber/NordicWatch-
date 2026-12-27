# Phase 3D — Live Identity Provider Provisioning Addendum
**Date:** 2026-12-27  
**Baseline:** 6a2bdb5f8f76bc01853d9d96565587440110abf8  
**Disposition:** Partial provider provisioning passed; live integration and release remain NO_GO.

Following explicit owner approval of Auth0 registration terms and EU region, the authenticated Auth0 dashboard confirmed:

| Check | Observation | Result |
|---|---|---|
| Tenant provisioning | New dedicated tenant, region EU-2. The actual generated tenant identifier differed from the proposed human-readable name. | PASS |
| Environment | Friendly name NordicWatch Staging; environment tag Staging, verified after save and confirmation. | PASS |
| OIDC client | New first-party Regular Web Application, NordicWatch Public Beta — Staging. Default app left untouched. | PASS (provisioning only) |
| Redirect isolation | Allowed Callback URLs, Allowed Logout URLs, Allowed Web Origins, Application Login URI empty; cross-origin authentication unchecked. No staging or production redirect authorized pending staging origin verification and approval. | PASS (initial closed state) |
| Credential handling | Client secret masked; not revealed, copied or committed. No management API grant, broad Cloudflare credential or new paid subscription requested. | PASS within scope |
| Subscription | Dashboard shows a 22-day trial including non-Free-plan features. No billing information supplied or upgrade selected. Verify sustained free-plan entitlement for selected authentication and MFA methods before qualification. | OPEN |
| Hosted login and Worker binding | No runtime deployment, callback, user provisioning, test identity, MFA, secret binding, or hosted token exchange. | NOT RUN |

Exact tenant/client IDs, user identity, and credentials are omitted from repository evidence. The owner/operator must record them in the restricted staging change ticket. The actual tenant domain may be verified in the Auth0 application settings. EU region selection alone does not establish that all processing takes place in the EU or that privacy requirements are satisfied.

Next: approve and verify the dedicated hostname (proposed beta-staging.nordicwatch.eu); reconcile the two D1 migration ledgers; verify free-plan-supported provider settings, single exact staging callback, server-side authorization-code authentication, verified email and owner MFA/recovery; set secret values directly in approved protected Worker secret storage with owner/operator supervision; deploy private components with flags off. Keep registration closed and production unchanged. SAT-01–10 remain not accepted in full; prior local evidence is unchanged.
