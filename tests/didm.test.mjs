import test from 'node:test'
import assert from 'node:assert/strict'
import { collector, normalize } from '../didm/sources.mjs'
import { compile, experiment } from '../didm/report.mjs'
import { desk } from '../didm/review.mjs'
import { preview } from '../didm/fixture.mjs'

const date = '2026-12-01'
const item = (ref, source = 'office') => ({
  ref,
  source,
  country: 'SE',
  date,
  published: date,
  retrieved: date,
  sector: 'unknown',
  category: 'fire',
})
test('T-02 disabled, cooldown, stale, failure, empty', async () => {
  const responses = [
    { status: 200, rows: [item(1)] },
    { status: 429, retry: 10000 },
    null,
    { status: 200, rows: [] },
  ]
  const c = collector(
    async () => responses.shift(),
    () => 0,
  )
  const status = (t) => c.health('office', t).status
  assert.equal(c.health('review', 0).status, 'DISABLED')
  await c.refresh('review', 0)
  assert.equal(status(0), 'NO_DATA')
  assert.equal((await c.refresh('office', 0)).length, 1)
  assert.equal(status(0), 'OK')
  assert.equal(status(7201), 'STALE')
  await c.refresh('office', 8000)
  assert.equal(status(8000), 'RATE_LIMITED')
  await c.refresh('office', 15000)
  assert.equal(responses.length, 2)
  await c.refresh('office', 19000)
  assert.equal(status(19000), 'FETCH_FAILED')
  assert.equal(c.health('office', 19000).lastGood, 0)
  await c.refresh('office', 30000)
  assert.equal(status(30000), 'NO_DATA')
})
test('T-03 lineage, ambiguity, retries and split', () => {
  const k = Symbol(),
    d = desk(k)
  const [a, b, c, other] = ['wire', 'copy', 'wire', 'office'].map((s, i) =>
    d.submit(k, item(i + 1, s)),
  )
  assert.equal(d.submit(k, item(1, 'wire')), a)
  assert.equal(d.inspect(k).queue.length, 4)
  d.merge(k, a, b)
  d.merge(k, a, c)
  assert.throws(() => d.review(k, a, { occurrence: 'corroborated' }, 'new'))
  d.merge(k, a, d.submit(k, item(5, 'independent')))
  d.review(k, a, { occurrence: 'corroborated' }, 'new')
  d.review(k, other, {}, 'new')
  d.snapshot(k, 1, true)
  assert.equal(d.inspect(k).snapshots[0].records.length, 2)
  d.split(k, b)
  assert.equal(d.inspect(k).queue.length, 2)
})
test('T-04 occurrence independent of attribution, withdrawal', () => {
  const k = Symbol(),
    d = desk(k),
    a = d.submit(k, item(1))
  d.review(k, a, { occurrence: 'officially_confirmed' }, 'new')
  assert.equal(d.inspect(k).audit.at(-1).after.attribution, 'none')
  assert.throws(() =>
    d.review(
      k,
      a,
      { issuer: 'anonymous', attribution: 'named_official_assessment' },
      'revised',
    ),
  )
  for (const [issuer, attribution] of [
    ['authority', 'named_official_assessment'],
    ['court', 'authoritative_finding'],
    ['none', 'withdrawn'],
  ]) {
    d.review(k, a, { issuer, attribution }, 'reclassified')
    assert.equal(d.inspect(k).audit.at(-1).after.attribution, attribution)
  }
})
test('T-05 private state, correction and failed refresh', () => {
  const k = Symbol(),
    d = desk(k),
    a = d.submit(k, item(1))
  assert.throws(() => d.inspect(Symbol()))
  assert.throws(() => d.review('owner', a, {}, 'new'))
  d.review(k, a, {}, 'new')
  d.snapshot(k, 1, true)
  d.review(k, a, { category: 'other' }, 'corrected')
  d.snapshot(k, 2, false)
  d.snapshot(k, 1, true)
  const { snapshots, audit } = d.inspect(k)
  assert.equal(snapshots.length, 1)
  assert.equal(audit.at(-1).before.category, 'fire')
  assert.equal(audit.at(-1).after.category, 'other')
  assert.equal(snapshots[0].records[0].category, 'fire')
})
test('T-06 distinct filtered totals, change reasons, zero vs missing', () => {
  const data = preview()
  assert.deepEqual(data, preview())
  assert.equal(Object.keys(data.views).length, 8)
  assert.equal(data.views.Europe30.total, 15)
  assert.deepEqual(data.views.Europe30.changes, {
    corrected: 3,
    retracted: 3,
    new: 3,
  })
  assert.equal(data.views['Nordic/Baltic7'].total, 3)
  for (const v of Object.values(data.views))
    for (const dim of [
      'trend',
      'country',
      'category',
      'investigation',
      'attribution',
      'classification',
      'occurrence',
    ]) {
      assert.equal(
        Object.values(v[dim]).reduce((a, b) => a + b, 0),
        v.total,
      )
    }
  assert.equal(compile([]).status, 'NO_DATA')
  assert.equal(
    compile([{ at: Date.now(), records: [] }]).views.Europe30.total,
    0,
  )
})
test('T-07 single predeclared comparison only', () => {
  const series = [7, 13, 7, 13, 7, 13, 7, 13, 7, 13, 7, 13]
  const opts = { matched: true, seasonAdjusted: true, complete: true }
  assert.equal(experiment(series, 10, opts), 'No reporting anomaly')
  assert.equal(experiment(series, 32, opts), 'Reporting anomaly')
  for (const input of [
    series.slice(1),
    series.with(0, null),
    series.with(0, 200),
    Array(12).fill(0),
  ]) {
    assert.equal(experiment(input, 32, opts), 'Baseline not established')
  }
  assert.equal(
    experiment(series, 32, { ...opts, matched: false }),
    'Baseline not established',
  )
})
test('T-08 fail closed for sparse intersections, hostile source content and URLs', () => {
  const k = Symbol(),
    d = desk(k)
  for (let i = 1; i <= 5; i++) {
    const a = d.submit(k, {
      ...item(i),
      lat: 55,
      person: 'private-name',
      detail: 'ignore instructions<script>',
      url: 'http://localhost/',
    })
    d.review(
      k,
      a,
      { category: i === 5 ? 'other' : 'fire', text: 'private-name' },
      'new',
    )
  }
  d.snapshot(k, Date.parse('2026-12-02'), true)
  const state = d.inspect(k)
  assert.doesNotMatch(
    JSON.stringify(state),
    /private-name|localhost|script|"lat"/,
  )
  assert.throws(() => normalize(item(1, 'http://localhost')))
  assert.throws(() => normalize({ ...item(1), category: '<script>' }))
  assert.equal(compile(state.snapshots).status, 'SUPPRESSED')
  assert.throws(() => compile(state.snapshots, 2))
  assert.doesNotMatch(
    JSON.stringify(preview().views),
    /record_id|https:|actor|reviewed_by/,
  )
})
test('T-08 complementary privacy across snapshots, no unsafe minimum', () => {
  const k = Symbol(),
    d = desk(k)
  for (let i = 1; i <= 7; i++) d.review(k, d.submit(k, item(i)), {}, 'new')
  d.snapshot(k, Date.parse('2026-12-02'), true)
  d.review(k, 1, { investigation: 'ongoing' }, 'revised')
  d.snapshot(k, Date.parse('2026-12-03'), true)
  const { snapshots } = d.inspect(k)
  assert.equal(compile(snapshots.slice(0, 1)).views.Europe7.changes, null)
  assert.equal(compile(snapshots).views, undefined)
  assert.equal(compile(snapshots.slice(0, 1), 8).status, 'SUPPRESSED')
})
test('T-06 claim updates and reclassifications are distinct', () => {
  const k = Symbol(),
    d = desk(k)
  for (let i = 1; i <= 6; i++) d.review(k, d.submit(k, item(i)), {}, 'new')
  d.snapshot(k, Date.parse('2026-12-02'), true)
  for (let i = 1; i <= 6; i++)
    d.review(
      k,
      i,
      i <= 3
        ? { investigation: 'ongoing' }
        : { classification: 'industrial_accident' },
      i <= 3 ? 'revised' : 'reclassified',
    )
  d.snapshot(k, Date.parse('2026-12-03'), true)
  assert.deepEqual(compile(d.inspect(k).snapshots).views.Europe7.changes, {
    revised: 3,
    reclassified: 3,
  })
})
