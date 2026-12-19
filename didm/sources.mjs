// Fixed synthetic adapters only. No user-controlled destinations or outbound fetch.
export const registry = Object.freeze(
  [
    ['office', 'Example public office', 'official'],
    ['wire', 'Example wire', 'reporting'],
    ['copy', 'Example syndication', 'reporting'],
    ['independent', 'Example newsroom', 'reporting'],
    ['review', 'European public notices', 'official'],
  ].map(([id, publisher, type]) =>
    Object.freeze({
      id,
      publisher,
      type,
      interval: 3600,
      access: id === 'review' ? 'pending' : 'fixture',
      url: 'https://' + id + '.invalid/',
    }),
  ),
)
export const nordic = 'SE NO DK FI IS EE LV LT'.split(' ')
export const countries = new Set([
  ...nordic,
  ...'AL AD AT BY BE BA BG HR CY CZ FR DE GR HU IE IT LI LU MT MD MC ME NL MK PL PT RO RU SM RS SK SI ES CH UA GB VA'.split(
    ' ',
  ),
])
export function check(value, options) {
  if (!options.includes(value)) throw Error('Invalid controlled value')
  return value
}
export function day(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw Error('Invalid date')
  return value
}
export function normalize(row) {
  const source = registry.find(
    (s) => s.id === row.source && s.access === 'fixture',
  )
  if (
    !source ||
    !countries.has(row.country) ||
    !Number.isSafeInteger(row.ref) ||
    row.ref < 1
  )
    throw Error('Rejected input')
  const lineage = source.id === 'copy' ? 'wire' : source.id
  return {
    country: row.country,
    date: day(row.date),
    sector: check(row.sector, [
      'defence-related manufacturing',
      'other relevant industrial activity',
      'unknown',
    ]),
    category: check(row.category, [
      'fire',
      'explosion',
      'operational disruption',
      'other',
      'unspecified',
    ]),
    evidence: {
      id: source.id + '-' + row.ref,
      lineage,
      publisher: source.publisher,
      type: source.type,
      url: source.url + row.ref,
      published: day(row.published),
      retrieved: day(row.retrieved),
    },
  }
}
// Independent per-source clocks. Adapter supplied only by the private test harness.
export function collector(read, random = Math.random) {
  const states = new Map(),
    busy = new Set()
  function health(id, now) {
    const src = registry.find((s) => s.id === id)
    if (src?.access !== 'fixture') return { status: 'DISABLED', lastGood: null }
    const s = states.get(id) ?? { status: 'NO_DATA', lastGood: null, next: 0 }
    const stale = s.lastGood !== null && now - s.lastGood > 2 * src.interval
    return {
      ...s,
      stale,
      status: stale && s.status === 'OK' ? 'STALE' : s.status,
    }
  }
  async function refresh(id, now) {
    const s = health(id, now)
    if (
      s.status === 'DISABLED' ||
      s.next > now ||
      busy.size ||
      !Number.isSafeInteger(now)
    )
      return null
    busy.add(id)
    let retry = 0
    try {
      const response = await read(id)
      if (response.status === 429)
        retry = Math.max(
          3600,
          Number.isSafeInteger(response.retry) ? response.retry : 0,
        )
      if (
        response.status !== 200 ||
        !Array.isArray(response.rows) ||
        response.rows.length > 500
      )
        throw Error()
      const rows = response.rows.map((row) => normalize({ ...row, source: id }))
      states.set(id, {
        status: rows.length ? 'OK' : 'NO_DATA',
        lastGood: now,
        next: now + 3600,
        errors: 0,
      })
      return rows
    } catch {
      const errors = (s.errors ?? 0) + 1
      states.set(id, {
        status: retry ? 'RATE_LIMITED' : 'FETCH_FAILED',
        lastGood: s.lastGood,
        errors,
        next:
          now +
          Math.max(retry, Math.min(86400, 3600 * 2 ** (errors - 1))) +
          Math.floor(random() * 60),
      })
      return null
    } finally {
      busy.delete(id)
    }
  }
  return { health, refresh }
}
