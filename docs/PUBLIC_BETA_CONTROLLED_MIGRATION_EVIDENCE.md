# Controlled D1 migration — execution record

Date 2026-12-27. Change NW-PB-D1-V2-20261227. Disposition: MIGRATION PASS; overall Public Beta release HOLD.

## Execution evidence
- GitHub repository visibility confirmed PUBLIC; no credential, account/DB UUID, manifest or raw provider output committed.
- Environment nordicwatch-d1-staging-v2-migration: exactly development branch, zero tags, owner reviewer, admin bypass disabled. Owner-operated review, not independent QA.
- Local retained workspace qualification 393/393 (77 beta/control + 316 existing), 21 checks. Four migration blobs hash-pinned. No claim all retained local source files independently compared.
- Validate-only GitHub Actions run 52161095676, commit 46e08215e617df7f644939599f0be34545034926: qualify success and migrate skipped; pinned Wrangler 4.177.0 installed without Cloudflare credentials.
- Same-day account-owned D1 Write token was explicitly approved, created with only D1 Write for the account and expiration on 27 December 2026; no database-level scope available. Both token and manifest stored as protected environment secrets only and not printed. Owner authorized exact run #2.
- Migration run [52161324133](https://github.com/rospiggen-cyber/NordicWatch-/actions/runs/52161324133), commit f238e98b45ac8b97e813bc26a182d37a91bdab8b: qualify and migrate succeeded. Environment review recorded by GitHub. Both provider v2 identities/EU jurisdiction, exact blank schemas, pre-migration recovery bookmarks verified before first write. Recoverable UTC timestamp 2026-12-27T19:42:38.636Z (individual bookmark values intentionally omitted; provider timestamp lookup available within retention). No restore attempted.
- Identity ordinary Wrangler apply verified exact schema, ordered ledger and initial closed/empty state. Beta ordinary Wrangler apply likewise verified schema, ordered ledger and initial closed/empty state. Job log emitted only sanitized success lines. No manual ledger entries, Worker deployment, DNS action or production route change.
- Token was immediately deleted in Cloudflare; account token list returned empty. Both newly created GitHub environment secrets deleted; environment confirmed no secrets, exact branch constraint and required reviewer retained.

## Independent live dashboard inspection
Direct read-only Cloudflare D1 console checks after revocation:
| Database | Ledger result ordered by id | Additional evidence |
|---|---|---|
| nordicwatch-identity-staging-v2 | 0001_identity.sql | auth_flows=0; identity_sessions=0 |
| nordicwatch-beta-staging-v2 | 0001_access.sql; 0002_analytics.sql; 0003_feedback.sql | signup_open=0; signup_cap=100; enrolled=0; version=0; accounts=0; grants=0; logins=0; analytics=0; feedback=0; audit=0 |

Final D1 dashboard list contained four databases. Original beta and identity names/UUIDs retained; their displayed operation counters/row-write totals and storage matched the pre-run inventory (beta 38 queries/232 reads/61 writes/167.94 kB; identity 7/34/9/40.96 kB). No operation issued to either original. D1 billed usage $0.00 at observed time, not future cost guarantee. Post-migration v2 schema and complete initial table counts checked by runner; dashboard separately checked ledger and selected aggregate state as above.

## Remaining release gates

Migration qualification now PASS for the v2 pair. The trigger is being reset to validate-only; future remote writes require a new authorization, fresh request and credential. No actual staging Worker, OIDC secret, access boundary, endpoint, live SAT or production release verified. Next: verify separate Worker deployment path, private origin/preview disabled, explicit staging config, owner MFA/registration controls, closed-gateway live probes and full SAT. Do not reuse the deleted migration credential or bind originals.
