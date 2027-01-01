import { desk } from './review.mjs'
import { compile } from './report.mjs'
import { registry } from './sources.mjs'
export function preview() {
  const key = Symbol(),
    d = desk(key)
  const now = Date.UTC(2026, 11, 19)
  let ref = 0
  function group(country, ago, category, count) {
    const date = new Date(now - ago * 86400000).toISOString().slice(0, 10)
    const ids = []
    for (let i = 0; i < count; i++) {
      const id = d.submit(key, {
        date,
        country,
        source: 'office',
        category,
        ref: ++ref,
        published: date,
        retrieved: date,
        sector: 'unknown',
      })
      d.review(
        key,
        id,
        {
          occurrence: 'officially_confirmed',
          investigation: category === 'fire' ? 'ongoing' : 'unknown',
        },
        'new',
      )
      ids.push(id)
    }
    return ids
  }
  const revise = group('DK', 14, 'other', 3)
  const retract = group('FR', 10, 'unspecified', 3)
  group('DE', 6, 'operational disruption', 6)
  group('FI', 25, 'fire', 3)
  group('PL', 51, 'other', 4)
  group('EE', 131, 'operational disruption', 3)
  d.snapshot(key, now - 86400000, true)
  group('SE', 1, 'other', 3)
  for (const id of revise)
    d.review(key, id, { category: 'operational disruption' }, 'corrected')
  for (const id of retract) d.review(key, id, {}, 'retracted')
  d.snapshot(key, now, true)
  return {
    ...compile(d.inspect(key).snapshots),
    sources: registry.map(
      (s) =>
        s.publisher + ' · ' + (s.access === 'fixture' ? 'fixture' : 'DISABLED'),
    ),
  }
}
