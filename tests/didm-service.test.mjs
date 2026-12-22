import test from 'node:test'
import assert from 'node:assert/strict'
import { scan, collect, cacheURL, HOUR } from '../didm/cache.mjs'
import { service, apply } from '../didm/service.mjs'
import initial from '../didm/initial.mjs'

const now = initial.at + HOUR
function payload() {
  const sources = {}
  for (const [name, id] of Object.entries({
    se: 'HA111',
    prop: 'HA031',
    eu: 'ip_26_2',
    no: '123',
    council: '2026/12/18/test',
  })) {
    sources[name] = {
      success: now,
      status: 'OK',
      rows: [
        {
          id,
          title: name === 'eu' ? 'Defence industry disruption' : 'Budget',
          date: '2026-12-18',
        },
      ],
    }
  }
  return { stage: 'evidence-staging', sources }
}
test('T-02/T-08 approved staging origin only, no raw content or URL injection', async () => {
  const p = payload()
  Object.assign(p.sources.eu.rows[0], {
    person: 'private',
    lat: 12,
    url: 'https://invalid.test/',
  })
  const result = await collect(now, async (u, opts) => {
    assert.equal(u, cacheURL)
    assert.equal(opts.redirect, 'error')
    return Response.json(p)
  })
  assert.equal(result.queue.length, 1)
  assert.doesNotMatch(
    JSON.stringify(result),
    /private|invalid.test|Defence industry disruption/,
  )
  assert.match(result.queue[0].evidence.url, /^https:\/\/ec.europa.eu\//)
  for (const id of ['https://localhost', 'ip_26_2?test', 'ip_26_2#name']) {
    p.sources.eu.rows[0].id = id
    assert.equal(scan(p, now).queue.length, 0)
  }
  assert.throws(() => scan({ ...p, fixture: true }, now))
  p.sources.eu.rows[0].synthetic = true
  assert.equal(scan(p, now).health[3].status, 'FETCH_FAILED')
})
test('T-02 retry-after and partial batch never replace the last complete scan', async () => {
  const original = {
    rows: [],
    version: 0,
    good: initial.at,
    snapshots: [{ at: initial.at, records: [] }],
  }
  const batch = await collect(
    now,
    async () =>
      new Response(null, { status: 429, headers: { 'retry-after': '14400' } }),
  )
  const { state } = apply(original, batch)
  assert.equal(state.status, 'RATE_LIMITED')
  assert(state.next >= now + 4 * HOUR)
  const p = payload()
  delete p.sources.no
  const partial = apply(state, scan(p, now + 5 * HOUR)).state
  assert.equal(partial.status, 'PARTIAL')
  assert.deepEqual(partial.snapshots, original.snapshots)
  assert.equal(partial.rows.length, 0)
})
test('T-05 durable workflow, no silent approval, stale edits and privacy', async () => {
  const store = new Map()
  store.put = (k, v) => store.set(k, structuredClone(v))
  store.transaction = (f) => f(store)
  store.list = ({ prefix }) =>
    new Map([...store].filter(([key]) => key.startsWith(prefix)))
  let calls = 0
  const call = (op, form) =>
    service(
      store,
      new Request('https://internal/didm/' + op, {
        method: 'POST',
        body: new URLSearchParams(form),
      }),
      async (url) => {
        calls++
        if(url!==cacheURL)return new Response(null,{status:429})
        const p = payload()
        for (const f of Object.values(p.sources)) f.success = Date.now() - 500
        return Response.json(p)
      },
    )
  await call('run')
  await call('run')
  assert.equal(calls, 8)
  assert.equal((await (await call("read")).json()).europe.filter(x=>x.status==="RATE_LIMITED").length,7)
  const admin = await (await call('admin')).json()
  assert.equal(admin.rows.length, 1)
  assert.equal(admin.rows[0].approved, false)
  const form = {
    op: 'new',
    version: '1',
    id: '1',
    verified: 'yes',
    country: 'FI',
    date: '2026-12-18',
    category: 'other',
    sector: 'unknown',
    issuer: 'none',
    investigation: 'unknown',
    occurrence: 'reported',
    attribution: 'none',
    classification: 'unknown',
  }
  assert.equal(
    (await call('edit', { ...form, attribution: 'named_official_assessment' }))
      .status,
    409,
  )
  assert.equal((await call('edit', form)).status, 204)
  assert.equal((await call('edit', form)).status, 409)
  const summary = await (await call('read')).json()
  assert.equal(summary.status, 'SUPPRESSED')
  assert.doesNotMatch(
    JSON.stringify(summary),
    /ip_26_2|reviewer|audit|country|https:/,
  )
  assert.equal((await (await call('admin')).json()).log.length, 2)
})
