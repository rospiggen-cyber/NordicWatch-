import { normalize, check, countries, day } from './sources.mjs'
const reasons = ['new', 'revised', 'corrected', 'reclassified', 'retracted']
export const statuses = {
  occurrence: [
    'reported',
    'corroborated',
    'officially_confirmed',
    'disputed',
    'retracted',
  ],
  investigation: ['unknown', 'ongoing', 'officially_concluded'],
  classification: [
    'industrial_accident',
    'suspected_hostile_activity',
    'officially_attributed_hostile_activity',
    'unknown',
  ],
  attribution: [
    'none',
    'unverified_media_claim',
    'named_official_assessment',
    'authoritative_finding',
    'withdrawn',
  ],
  issuer: ['none', 'anonymous', 'unsupported', 'authority', 'court'],
  category: [
    'fire',
    'explosion',
    'operational disruption',
    'other',
    'unspecified',
  ],
}
const copy = structuredClone
export function desk(owner, saved = {}, adapter = normalize) {
  if (typeof owner !== 'symbol') throw Error('Private capability required')
  const rows = new Map((saved.rows ?? []).map((r) => [r.id, copy(r)])),
    audit = [],
    snapshots = copy(saved.snapshots ?? [])
  let sequence = Math.max(0, ...rows.keys())
  function auth(key) {
    if (key !== owner) throw Error('Forbidden')
  }
  function save(before, after, reason) {
    const record = { ...after, revision: (before?.revision ?? 0) + 1, reason }
    rows.set(record.id, record)
    audit.push(
      copy({
        before,
        after: record,
        actor: 'owner',
        at: new Date().toISOString(),
        reason,
      }),
    )
    return record.id
  }
  function submit(key, input) {
    auth(key)
    const { evidence, ...base } = adapter(input)
    const existing = [...rows.values()].find((x) =>
      x.refs.some((r) => r.id === evidence.id),
    )
    if (existing) {
      if (existing.merged) return existing.merged
      return existing.id
    }
    // Distinct references always require human resolution, even on the same day.
    return save(
      null,
      {
        ...base,
        id: ++sequence,
        refs: [evidence],
        approved: false,
        occurrence: 'reported',
        investigation: 'unknown',
        classification: 'unknown',
        issuer: 'none',
        attribution: 'none',
      },
      'submitted',
    )
  }
  function review(key, id, patch, reason) {
    auth(key)
    check(reason, reasons)
    const old = rows.get(id)
    if (!old || old.merged) throw Error('Unavailable')
    const next = { ...old, approved: true }
    for (const [field, values] of Object.entries(statuses)) {
      if (Object.hasOwn(patch, field)) next[field] = check(patch[field], values)
    }
    if (patch.country) next.country = check(patch.country, [...countries])
    if (patch.date) next.date = day(patch.date)
    if (patch.sector)
      next.sector = check(patch.sector, [
        'defence-related manufacturing',
        'other relevant industrial activity',
        'unknown',
      ])
    if (reason === 'retracted') next.occurrence = 'retracted'
    if (next.occurrence === 'retracted' && reason !== 'retracted')
      throw Error('Use retraction')
    if (
      next.occurrence === 'corroborated' &&
      new Set(next.refs.map((r) => r.lineage)).size < 2
    )
      throw Error('Not independent')
    const official = next.refs.some((r) => r.type === 'official')
    if (next.occurrence === 'officially_confirmed' && !official)
      throw Error('Official reference required')
    if (
      ['authoritative_finding', 'named_official_assessment'].includes(
        next.attribution,
      )
    ) {
      if (
        !official ||
        next.issuer !==
          (next.attribution === 'authoritative_finding' ? 'court' : 'authority')
      )
        throw Error('Issuer mismatch')
    }
    if (
      next.classification === 'officially_attributed_hostile_activity' &&
      !['authoritative_finding', 'named_official_assessment'].includes(
        next.attribution,
      )
    )
      throw Error('Unsupported classification')
    save(old, next, reason)
  }
  function merge(key, a, b) {
    auth(key)
    const x = rows.get(a),
      y = rows.get(b)
    if (
      !x ||
      !y ||
      [...rows.values()].some((r) => r.merged === b) ||
      a === b ||
      x.merged ||
      y.merged ||
      x.country !== y.country ||
      y.refs.length !== 1
    )
      throw Error('Invalid merge')
    save(x, { ...x, approved: false, refs: [...x.refs, ...y.refs] }, 'merge')
    save(y, { ...y, approved: false, merged: a }, 'merge')
  }
  function split(key, id) {
    auth(key)
    const y = rows.get(id),
      x = rows.get(y?.merged)
    if (!x || x.merged) throw Error('Invalid split')
    save(
      x,
      {
        ...x,
        approved: false,
        refs: x.refs.filter((r) => r.id !== y.refs[0].id),
      },
      'split',
    )
    save(y, { ...y, approved: false, merged: null }, 'split')
  }
  function snapshot(key, at, success) {
    auth(key)
    const last = snapshots.at(-1)
    if (success !== true || last?.at === at) return false
    if (!Number.isSafeInteger(at) || at <= (last?.at ?? 0))
      throw Error('Invalid clock')
    snapshots.push(
      copy({
        at,
        records: [...rows.values()].filter((x) => x.approved && !x.merged),
      }),
    )
    return true
  }
  return {
    submit,
    review,
    merge,
    split,
    snapshot,
    inspect(key) {
      auth(key)
      return copy({
        rows: [...rows.values()],
        audit,
        snapshots,
        queue: [...rows.values()].filter((r) => !r.approved && !r.merged),
      })
    },
  }
}
