import { day } from './sources.mjs'
export const HOUR = 3600000
export const cacheURL =
  'https://nordicwatch-evidence-staging.rospiggen.workers.dev/publications'
const riks = 'https://data.riksdagen.se/dokument/'
export const sources = {
  se: ['Riksdag · questions', /^H[A-Z]11[1-9]\d{0,5}$/, riks, '.html'],
  prop: ['Riksdag · bills', /^H[A-Z]03[1-9]\d{0,5}$/, riks, '.html'],
  no: [
    'Stortinget · updates',
    /^[1-9]\d{0,7}$/,
    'https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=',
    '',
  ],
  eu: [
    'European Commission',
    /^ip_\d{2}_\d{1,6}$/,
    'https://ec.europa.eu/commission/presscorner/detail/en/',
    '',
  ],
  council: [
    'EU Council',
    /^\d{4}\/\d\d\/\d\d\/[a-z0-9-]{1,220}$/,
    'https://www.consilium.europa.eu/en/press/press-releases/',
    '/',
  ],
}
const press = {
  SWE: 'SVT',
  NOR: 'Aftenposten',
  FIN: 'Yle',
  DNK: 'Copenhagen Post',
  ISL: 'RÚV',
  EST: 'ERR',
  LVA: 'LSM',
  LTU: 'LRT',
}
const invalid = (x) =>
  !x || x.test || x.synthetic || x.demo || x.fixture || x.traceTest || x.mock
const sector =
  /defen[cs]e industr|defen[cs]e manufactur|försvarsindustri|forsvarsindustri|ammunition|munitions|arms manufactur|vapenindustr|våpenindustr/i
const disruption =
  /fire\b|\bbrand|brann|explosion|eksplosjon|disruption|produktionsstopp|driftsstans|shutdown|interruption/i
export const iso = (t) => new Date(t).toISOString().slice(0, 10)
export function scan(data, now) {
  if (invalid(data) || data.stage !== 'evidence-staging')
    throw Error('Invalid evidence')
  const health = [],
    queue = []
  for (const [key, [name, pattern, base, suffix]] of Object.entries(sources)) {
    const feed = data.sources?.[key]
    const item = measure(feed, name, now)
    health.push(item)
    if (item.status !== 'OK') continue
    for (const row of feed.rows) {
      if (
        invalid(row) ||
        typeof row.title !== 'string' ||
        row.title.length > 280 ||
        /[<>@]|\b(test|synthetic|fixture|demo|mock)\b/i.test(row.title) ||
        typeof row.id !== 'string' ||
        !pattern.test(row.id) ||
        typeof row.date !== 'string' ||
        !(Date.parse(row.date) <= now)
      )
        continue
      if (!sector.test(row.title) || !disruption.test(row.title)) continue
      // Descriptive slugs may include identifiers. Retain only opaque document codes.
      if (key === 'council') continue
      const ref = {
        id: key + '-' + row.id,
        publisher: name,
        type: 'official',
        lineage: key === 'prop' ? 'se' : key,
        url: base + row.id + suffix,
        published: day(row.date.slice(0, 10)),
        retrieved: iso(now),
      }
      queue.push({
        evidence: ref,
        date: ref.published,
        sector: 'unknown',
        category: 'unspecified',
      })
    }
  }
  for (const [id, name] of Object.entries(press))
    health.push(measure(data.regional?.[id], name, now, true))
  return { health, queue, at: now }
}
function measure(f, name, now, media = false) {
  const success =
    Number.isSafeInteger(f?.success) && f.success > 0 && f.success <= now
      ? f.success
      : null
  const status = invalid(f)
    ? 'FETCH_FAILED'
    : f.http === 429 || f.status === 'RATE_LIMITED'
      ? 'RATE_LIMITED'
      : f.status === 'STALE' || f.stale || (success && now - success > 2 * HOUR)
        ? 'STALE'
        : !success ||
            f.status !== 'OK' ||
            !Array.isArray(f.rows) ||
            f.rows.length > 100 ||
            f.rows.some(invalid)
          ? 'FETCH_FAILED'
          : f.rows.length
            ? 'OK'
            : 'NO_DATA'
  return {
    name,
    media,
    status,
    success,
    count: status === 'OK' ? f.rows.length : status === 'NO_DATA' ? 0 : null,
  }
}
export async function collect(now, fetcher = fetch) {
  const res = await fetcher(cacheURL, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) {
    const value = res.headers.get('retry-after')
    const wait = /^\d+$/.test(value)
      ? Number(value) * 1000
      : Date.parse(value) - now
    return {
      at: now,
      status: res.status === 429 ? 'RATE_LIMITED' : 'FETCH_FAILED',
      retry: Number.isFinite(wait) && wait > 0 ? wait : 0,
    }
  }
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error()
  const reader = res.body.getReader(),
    decoder = new TextDecoder()
  let text = '',
    bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((bytes += value.length) > 1500000) {
      await reader.cancel()
      throw Error()
    }
    text += decoder.decode(value, { stream: true })
  }
  return scan(JSON.parse(text + decoder.decode()), now)
}
