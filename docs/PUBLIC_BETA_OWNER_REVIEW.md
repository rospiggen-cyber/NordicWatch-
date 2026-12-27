# NordicWatch — owner decision and privacy/source review
**NW-DEC-PB-001 v0.1 · 2026-12-27 · OPEN / not approved**

## Owner decisions
| Decision | Proposal | Status |
|---|---|---|
| D01 Trial and cap | Rolling 336 hours; initial public cap 100, synthetic staging smaller | OPEN |
| D02 Identity | Auth0 candidate, hosted verified email flow, separate staging app/tenant and owner MFA/recovery | OPEN |
| D03 Deployment | Dedicated staging hostname, isolated resource IDs, provider operator access; no production bindings | OPEN |
| D04 Scope / legacy | Approved protected feature/source list; classify independent legacy public paths and close those intended private with migration and PWA plan | OPEN |
| D05 Controller / contact | Owner verifies legal entity, postal/contact and privacy/support contact, provider processing arrangements, purposes, basis, rights and terms | OPEN |
| D06 Data retention | URS proposals below; confirm each purpose, exceptions, backups and deletion process | OPEN |
| D07 Operations | Cost limits, monitored sources, thresholds, escalation and backup/restore targets | OPEN |
| D08 Measurement hypotheses | 20 verified external accounts, 50% measurable D0 activation (not yet implemented), 30% matured measured D7 return, 5 substantive feedback; no unresolved Critical/High issues | OPEN |
| D09 Communications | Voluntary in-app surveys only; no marketing email without separate approved process; trailer CTA after production smoke test | OPEN |
| D10 Release | Accept RTM dispositions and staging evidence; separate explicit owner launch authorization | NOT GRANTED |

## Processing inventory (draft, not a lawful-basis determination)
| Purpose / store | Data | Controls / review |
|---|---|---|
| Identity / hosted provider + identity D1 | Verified email, issuer+subject, signed MFA result, opaque session hash and expiry, transient flow state/verifier/nonce | Separate identity DB, restricted worker, no stored OAuth tokens. Provider logging, data location, access, recovery and retention to verify. |
| Account / beta D1 | Account ID, email, issuer+subject, account type/status, verification, trial dates, entitlement version, lifecycle and denial/login IDs | Owner-only list and scoped admin export; essential operational purpose separate from optional analytics. Approval and cleanup pending. |
| Security / admin audit | Actor/target IDs, reason, previous/new state, timestamp; sanitized denial categories and login events | App-level immutable triggers, restricted access. No raw tokens/feedback text. Privileged DB access, event retention and export review pending. |
| Optional product usage | Pseudonymous subject, random event/session IDs, coarse feature, server timestamp, policy version and consent | Default off; opt-in/withdrawal deletes optional events and session state. No target/position/search/content or fingerprint tracking. Observed subset only; retention job not implemented. |
| Feedback and surveys | Account association, category, bounded voluntary comments, optional coarse feature, usefulness/continuation, wave and triage | Owner-only, warnings, no automatic logs/images, minimized theme export, staging-only cutoff handler off. Review free text handling and small-group risk. |
| Operations / provider logs / backups | Provider-dependent logs, infrastructure reliability, IP/metadata if present, copies of operational records | Inventory actual vendor settings and approved purpose, strict operator access, redaction/expiry/restore plan. |
| Source data | Upstream public-source material, derived analysis, provider terms and attribution | Review per-source rights, permitted collection/display/export and retention; not assume all public data is reusable. |

Proposed retention from URS, **not approved**: unverified 7 days; raw optional analytics 90 days; truly anonymous aggregate 12 months; expired non-returning accounts review/delete or anonymize after 90 days; essential audit/security initial 90 days; feedback 6 months (staging handler supports 30–365 days); documented backup plan. Identity flows expire 10 minutes, app sessions up to 30 minutes subject to provider token expiry; provider records and backups separate. No approved deletion/retention policy, rights workflow or production purge currently. Confirm exceptions and restore handling before collection. Do not enable collection until approval.

## Source-family release register (not licence clearance)
| Feature / source family | Current branch approach | Required approval / evidence |
|---|---|---|
| ADS-B / adsb.lol and actual proxy | /api/air behind exact allowlist; actual private adapter missing | Verify deployed implementation, rights, quota, caching, distribution and export |
| Fintraffic/Digitraffic AIS | Isolated maritime wrapper, pilot scope | Exact dataset/terms/attribution, rate and redistribution confirmation |
| OSM-derived map tiles / Leaflet | /api/tiles gated; actual tile adapter missing | Provider terms, volume, attribution, software notices, caching/use limits |
| GDELT / news / official feeds | Approved private event gateway only, not former full browser coverage | Per-feed terms, source provenance and excerpt/display/export rights |
| Copernicus EMS catalogue/products | Earth Observation standalone withheld; some collector-derived events may be in feed | Catalogue versus underlying imagery/product rights, sync/export limits |
| Defence/civil/infrastructure/strategic and external reports | Isolated event/infra wrappers; standalone labs/reviews/static fixtures withheld | Expand deployed registry to each source; confirm rights, limitations, attribution and provenance |
| Imports, static snapshots and labs | Withheld from private artifact | No exposure unless separately reviewed |
Keep all unapproved source routes disabled. Do not misstate live/source coverage. Existing independently public legacy deployment is not changed by this branch.

## Pre-registration notice/terms content checklist — draft only
Do not publish as final policy. Fill and approve legal controller identity and contact; purpose-specific bases and categories; recipients/processors/transfers; retention and deletion process; rights/contact/complaint information; separate optional product analytics choice and withdrawal; security/session cookie explanation; 14-day rolling free trial, no auto-charge and expiry behavior; feedback handling; terms, acceptable use, source/data coverage and uncertainty, disclaimers, limitations, support and version. Verify rendered/accessibility and version acceptance before signup. No legal sufficiency conclusion. URS NW-NFR-001 / 002 / 004 / 005 remain open.
