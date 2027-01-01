# NW-URS-DIDM-001 v0.1 · plan before changes

Base b7a668f. Staging is an allowlisted static build behind beta-staging.mjs (owner 00, session MAC checked before assets). The separate evidence-staging worker handles publication indexes, not reviewed occurrences. Browser delta saves are user-local. Do not mix their clocks, records, login or availability. No AGENTS.md found.

1. DIDM-003/004/005/015, NFR-002/003/009 → didm/sources.mjs, T-02/03/08. Disabled fixed registry, synthetic adapter, bounded inputs, closed vocabulary, lineage.
2. DIDM-006/007/008/009/011, NFR-001/005/006 → didm/review.mjs, T-04/05/06. Private, capability-controlled review and snapshot rehearsal, no admin HTTP surface. Confirm role and retention before durable storage.
3. DIDM-002/010/012/013/014/016 → didm/report.mjs, T-06/07/08. Suppress before rendering. Synthetic baseline experiments only.
4. DIDM-001, NFR-004/007/008 → tools/build-staging.mjs and didm/view.html, T-01/09. Opt-in offline build of aggregate views only. Test default and enabled builds, URL state, keyboard and layout. No production or staging push.
5. DIDM-017/018/019/020, NFR-010 → T-10 deferred. Record observed evidence, deviations and gates. No source onboarding, scheduling, credentials or migrations until approved.
