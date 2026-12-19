import { nordic, day } from './sources.mjs'
const DAY = 86400000
export const windows = [7, 30, 90, 365]
export const regions = ['Europe', 'Nordic/Baltic']
const visible = (r) => r?.approved && r.occurrence !== 'retracted'
function change(a, b) {
  if (!visible(a)) return visible(b) ? 'new' : null
  if (!visible(b))
    return b?.occurrence === 'retracted' ? 'retracted' : 'revised'
  if (a.revision === b.revision) return null
  return ['corrected', 'reclassified'].includes(b.reason) ? b.reason : 'revised'
}
function fields(r) {
  if (!r) return []
  return [
    r.country,
    r.date,
    r.category,
    r.occurrence,
    r.investigation,
    r.classification,
    r.attribution,
  ]
}
function add(hist, key) {
  hist[key] = (hist[key] ?? 0) + 1
}
export function compile(history, minimum = 3) {
  if (!Number.isSafeInteger(minimum) || minimum < 3) throw Error('Minimum 3')
  const prior = history.at(-2),
    current = history.at(-1)
  if (!current) return { status: 'NO_DATA' }
  const old = new Map(prior?.records.map((r) => [r.id, r])),
    fresh = new Map(current.records.map((r) => [r.id, r]))
  const pairs = [],
    groups = {}
  for (const id of new Set([...old.keys(), ...fresh.keys()])) {
    const a = old.get(id),
      b = fresh.get(id)
    if (!visible(a) && !visible(b)) continue
    const kind = prior ? change(a, b) : null
    // Protect intersections of all released dimensions, including time and revision.
    add(groups, JSON.stringify([fields(a), fields(b), kind]))
    pairs.push({ a, b, kind })
  }
  const meta = { at: current.at, previous: prior?.at ?? null, minimum }
  if (Object.values(groups).some((n) => n < minimum))
    return { ...meta, status: 'SUPPRESSED' }
  const end = Math.floor(current.at / DAY) * DAY
  const views = {}
  for (const region of regions)
    for (const days of windows) {
      const start = end - days * DAY
      const match = (r) =>
        r &&
        Date.parse(day(r.date)) >= start &&
        Date.parse(r.date) < end &&
        (region === 'Europe' || nordic.includes(r.country))
      const v = {
        total: 0,
        start,
        end,
        changes: prior ? {} : null,
        country: {},
        category: {},
        trend: {},
        investigation: {},
        attribution: {},
        occurrence: {},
        classification: {},
        sources: [],
      }
      for (const { a, b, kind } of pairs) {
        if (kind && (match(a) || match(b))) add(v.changes, kind)
        if (!match(b) || !visible(b)) continue
        v.total++
        for (const field of [
          'country',
          'category',
          'investigation',
          'occurrence',
          'classification',
        ])
          add(v[field], b[field])
        add(
          v.attribution,
          b.attribution === 'withdrawn' ? 'none' : b.attribution,
        )
        add(v.trend, b.date.slice(0, 7))
      }
      // Source metadata only. No raw text, identifiers or incident URLs.
      const refs = pairs.flatMap(({ a, b, kind }) => [
        ...(match(b) && visible(b) ? b.refs : []),
        ...(kind && match(a) ? a.refs : []),
      ])
      v.sources = [
        ...new Set(refs.map((r) => r.publisher + ' · ' + r.published)),
      ].sort()
      views[region + days] = v
    }
  return { ...meta, status: 'OK', views }
}
// Single predeclared synthetic series only. No inference enabled in the public view.
export function experiment(
  series,
  current,
  { matched = false, seasonAdjusted = false, complete = false } = {},
) {
  const unavailable = 'Baseline not established'
  if (
    !Array.isArray(series) ||
    !matched ||
    !seasonAdjusted ||
    !complete ||
    series.length !== 12 ||
    ![...series, current].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000,
    )
  )
    return unavailable
  const mean = series.reduce((a, b) => a + b) / 12
  const variance = series.reduce((a, b) => a + (b - mean) ** 2, 0) / 11
  if (mean < 5 || mean > 100 || variance > 1.5 * mean || variance < 0.5 * mean)
    return unavailable
  let probability = Math.exp(-mean),
    cdf = probability
  for (let k = 1; k < current; k++) {
    probability *= mean / k
    cdf += probability
  }
  return current > mean && 1 - cdf < 0.01
    ? 'Reporting anomaly'
    : 'No reporting anomaly'
}
