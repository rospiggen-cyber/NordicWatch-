import europeanSeed from './europe-initial.mjs'
import { collectEurope, coverage } from './europe.mjs'
import initial from './initial.mjs'
import { collect, HOUR, iso } from './cache.mjs'
import { desk, statuses } from './review.mjs'
import { countries, day } from './sources.mjs'
import { compile } from './report.mjs'
const key = Symbol('reviewer')
const make = (state) => desk(key, state, (x) => x)
const root = 'didm-v1'
const initialState = () => ({
  version: 0,
  rows: [],
  snapshots: [{ at: initial.at, records: [] }],
  health: initial.health,
  good: initial.at,
  checked: initial.at,
  status: 'OK',
  next: 0,
})
const publicStatus = (s, now) => {
  const result = compile(s.snapshots)
  // Empty reviewed corpus is absent coverage, never an observed zero.
  for (const v of Object.values(result.views ?? {})) {
    if (!v.total) {
      v.total = null
      if (!Object.keys(v.changes ?? {}).length) v.changes = null
    }
  }
  const health = s.health.map((f) => ({
    ...f,
    status:
      f.status === 'OK' && now - f.success > 2 * HOUR ? 'STALE' : f.status,
  }))
  const status =
    s.status === 'OK'
      ? now - s.good > 3 * HOUR ||
        health.some((f) => !f.media && f.status === 'STALE')
        ? 'STALE'
        : 'OK'
      : s.status
  return {
    ...result,
    europe: coverage(s.europe ?? europeanSeed, now).map(({url,...rest})=>rest),
    health,
    checked: s.checked,
    good: s.good,
    statusData: status,
    previousHealth: s.previousHealth ?? null,
  }
}
export const seed = () => publicStatus(initialState(), Date.now())
export function apply(state, batch) {
  const s = structuredClone(state),
    d = make(s)
  if (batch.europe) {
    s.europe = batch.europe.entries
    for (const row of batch.europe.queue) d.submit(key, row)
  }
  s.checked = batch.at
  s.health = batch.health ?? s.health
  s.status =
    batch.status ??
    (batch.health.slice(0, 5).every((f) => f.status === 'OK')
      ? 'OK'
      : 'PARTIAL')
  s.failures = s.status === 'OK' ? 0 : (s.failures ?? 0) + 1
  s.next =
    batch.at +
    Math.max(
      Math.min(12, 2 ** Math.min(s.failures, 4)) * HOUR - 90000,
      batch.retry || 0,
    ) +
    Math.floor(Math.random() * 60000)
  if (s.status === 'OK') {
    for (const row of batch.queue) d.submit(key, row)
    if (batch.at > s.good) d.snapshot(key, batch.at, true)
    s.previousHealth = state.goodHealth ?? initial.health
    s.goodHealth = batch.health
    s.good = batch.at
  }
  const { rows, snapshots, audit } = d.inspect(key)
  return {
    state: {
      ...s,
      rows,
      snapshots: snapshots.slice(-2),
      version: s.version + 1,
    },
    audit,
  }
}
function edit(s, data, now) {
  if (data.get('version') !== String(s.version)) throw Error()
  const d = make(s),
    id = Number(data.get('id')),
    op = data.get('op')
  if (op === 'merge') d.merge(key, id, Number(data.get('duplicate')))
  else if (op === 'split') d.split(key, id)
  else {
    const patch = Object.fromEntries(
      [...Object.keys(statuses), 'date', 'country', 'sector'].map((k) => [
        k,
        data.get(k),
      ]),
    )
    if (
      !countries.has(patch.country) ||
      ![
        'defence-related manufacturing',
        'other relevant industrial activity',
        'unknown',
      ].includes(patch.sector) ||
      day(patch.date) > iso(now) ||
      data.get('verified') !== 'yes'
    )
      throw Error()
    if (patch.attribution !== 'none' && patch.attribution !== 'withdrawn')
      throw Error()
    if (
      !['industrial_accident', 'unknown'].includes(patch.classification) ||
      patch.issuer !== 'none'
    )
      throw Error()
    const old = s.rows.find((r) => r.id === id)
    if (
      !old ||
      (!old.approved && op !== 'new' && op !== 'retracted') ||
      (old.approved && op === 'new')
    )
      throw Error()
    d.review(key, id, patch, op)
  }
  d.snapshot(key, now, true)
  const { rows, snapshots, audit } = d.inspect(key)
  return {
    state: {
      ...s,
      version: s.version + 1,
      rows,
      snapshots: snapshots.slice(-2),
    },
    audit,
  }
}
async function persist(tx, { state, audit }, refresh) {
  // Leave room under the Durable Object per-value limit. Never silently truncate.
  if (JSON.stringify(state).length > 110000) throw Error('Capacity')
  for (const [index, event] of audit.entries())
    await tx.put(
      'audit:' + String(state.version).padStart(12, '0') + ':' + index,
      event,
    )
  if (refresh)
    await tx.put('run:' + state.checked, {
      status: state.status,
      health: state.health,
      europe: state.europe ?? [],
    })
  if (state.version === 1)
    await tx.put('snapshot:' + initial.at, { at: initial.at, records: [] })
  if (state.snapshots.at(-1).at === state.checked || !refresh)
    await tx.put(
      'snapshot:' + state.snapshots.at(-1).at,
      state.snapshots.at(-1),
    )
  await tx.put(root, state)
}
export async function service(store, req, fetcher = fetch) {
  const action = new URL(req.url).pathname,
    now = Date.now()
  const read = async (client) => (await client.get(root)) ?? initialState()
  if (action === '/didm/read')
    return Response.json(publicStatus(await read(store), now))
  if (action === '/didm/admin') {
    const s = await read(store)
    const log = await store.list({ prefix: 'audit:', reverse: true, limit: 30 })
    return Response.json({
      version: s.version,
      rows: s.rows,
      log: [...log.values()],
    })
  }
  if (action === '/didm/edit') {
    const form = new URLSearchParams(await req.text())
    try {
      await store.transaction(async (tx) =>
        persist(tx, edit(await read(tx), form, now), false),
      )
    } catch {
      return new Response(null, { status: 409 })
    }
    return new Response(null, { status: 204 })
  }
  if (action !== '/didm/run') return new Response(null, { status: 404 })
  const reserved = await store.transaction(async (tx) => {
    const s = await read(tx)
    if (s.next > now) return false
    await tx.put(root, { ...s, next: now + HOUR })
    return s.europe ?? []
  })
  if (!reserved) return new Response(null, { status: 204 })
  const extra = collectEurope(reserved, now, fetcher)
  let batch
  try {
    batch = await collect(now, fetcher)
  } catch {
    batch = { status: 'FETCH_FAILED', at: now }
  }
  batch.europe = await extra
  await store.transaction(async (tx) => {
    const s = await read(tx)
    // A concurrent owner correction must never be replaced by an older snapshot.
    batch.at = Math.max(now, s.snapshots.at(-1).at + 1)
    await persist(tx, apply(s, batch), true)
  })
  return new Response(null, { status: 204 })
}
export function admin({ version, rows, log }, esc) {
  const select = (name, values, value) =>
    '<label>' +
    name +
    '<select name="' +
    name +
    '" required>' +
    values
      .map(
        (v) =>
          '<option ' +
          (value === v ? 'selected' : '') +
          '>' +
          esc(v) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const forms = rows
    .map((r) => {
      const start =
        '<form method="post" action="/beta/disruptions"><input type="hidden" name="version" value="' +
        version +
        '"><input type="hidden" name="id" value="' +
        r.id +
        '">'
      if (r.merged)
        return (
          start +
          'Merged #' +
          r.id +
          ' into #' +
          r.merged +
          '<button name="op" value="split">Split for review</button></form>'
        )
      const refs = r.refs
        .map(
          (ref) =>
            '<a rel="noopener noreferrer" target="_blank" href="' +
            esc(ref.url) +
            '">' +
            esc(ref.publisher) +
            ' · ' +
            esc(ref.published) +
            '</a>',
        )
        .join(' · ')
      const choices = {
        ...statuses,
        issuer: ['none'],
        classification: ['unknown', 'industrial_accident'],
        attribution: ['none', 'withdrawn'],
        sector: [
          'unknown',
          'defence-related manufacturing',
          'other relevant industrial activity',
        ],
      }
      return (
        '<details><summary>#' +
        r.id +
        ' · ' +
        (r.approved ? esc(r.occurrence) : 'Pending') +
        '</summary>' +
        refs +
        start +
        select('country', ['', ...[...countries].sort()], r.country) +
        '<label>Occurrence date (UTC)<input type="date" name="date" required value="' +
        (r.country ? esc(r.date) : '') +
        '"></label>' +
        Object.entries(choices)
          .map(([field, values]) => select(field, values, r[field]))
          .join('') +
        select(
          'op',
          r.approved
            ? ['revised', 'corrected', 'reclassified', 'retracted']
            : ['new', 'retracted'],
        ) +
        '<label><input type="checkbox" name="verified" value="yes" required>I checked scope, date, sources, independence and duplicates.</label><button>Record review</button></form>' +
        start +
        '<label>Duplicate record number<input name="duplicate" type="number" min="1" required></label><button name="op" value="merge">Merge for review</button></form></details>'
      )
    })
    .join('')
  return (
    '<a href="/beta/account">Account</a><p>Owner review · matched official documents only. Reject irrelevant leads by retracting. No new attribution permitted.</p>' +
    (forms || '<p>No documents awaiting review.</p>') +
    '<details><summary>Latest audit entries</summary>' +
    log
      .map(
        (e) =>
          '<p>' +
          esc(e.at) +
          ' · owner · ' +
          esc(e.reason) +
          '</p><code>' +
          esc(JSON.stringify({ before: e.before, after: e.after })) +
          '</code>',
      )
      .join('') +
    '</details>'
  )
}
