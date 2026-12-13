/**
 * Miscellaneous Standard Data — Phase 0 on standard ORBAT metadata.std.misc.
 * Catalogues: LRV, radar, SAGW, UAV, UCAV.
 * Enum-backed fields (type, explosive type, radar type, frequency band) store numeric enum ids.
 * Bases are no longer stored here; use the lrv-base enum list in Enum Management.
 */

const KEYS = ['lrv', 'radars', 'sagw', 'uav', 'ucav']

export function emptyMiscBook() {
  return {
    lrv: [],
    radars: [],
    sagw: [],
    uav: [],
    ucav: [],
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

export function miscFromMetadata(metadata) {
  const raw = metadata?.std?.misc
  if (!raw || typeof raw !== 'object') return emptyMiscBook()
  const book = emptyMiscBook()
  KEYS.forEach((key) => {
    book[key] = asArray(raw[key])
  })
  return book
}

export function metadataWithMisc(metadata, misc) {
  const base = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  const std = base.std && typeof base.std === 'object' ? { ...base.std } : {}
  std.misc = misc
  base.std = std
  return base
}

export function uid(prefix = 'misc') {
  const body = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return `${prefix}-${body}`
}

function same(a, b) {
  return String(a) === String(b)
}

export function upsertById(list, row) {
  const next = [...(list || [])]
  const index = next.findIndex((item) => same(item.id, row.id))
  if (index >= 0) next[index] = { ...next[index], ...row }
  else next.push(row)
  return next
}

export function removeById(list, id) {
  return (list || []).filter((item) => !same(item.id, id))
}

function optionalNumber(value, label, { min = null, max = null } = {}) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number)) throw new Error(`${label} must be a number.`)
  if (min != null && number < min) throw new Error(`${label} must be at least ${min}.`)
  if (max != null && number > max) throw new Error(`${label} must be at most ${max}.`)
  return number
}

function requiredNumber(value, label, bounds) {
  const number = optionalNumber(value, label, bounds)
  if (number == null) throw new Error(`${label} is required.`)
  return number
}

/** Enum ids are positive whole numbers. */
function requiredId(value, label) {
  const number = requiredNumber(value, label)
  if (!Number.isInteger(number) || number <= 0) throw new Error(`${label} is required.`)
  return number
}

function requiredText(value, label) {
  const text = String(value ?? '').trim()
  if (!text) throw new Error(`${label} is required.`)
  return text
}

function uniqueNames(rows, label) {
  const seen = new Set()
  rows.forEach((row) => {
    const key = String(row.name).trim().toLowerCase()
    if (seen.has(key)) throw new Error(`Duplicate ${label} name: ${row.name}`)
    seen.add(key)
  })
}

function flag(value) {
  return Boolean(value)
}

function enumId(row, idKey, legacyCodeKey, label) {
  if (row[idKey] != null && row[idKey] !== '') return requiredId(row[idKey], label)
  if (row[legacyCodeKey] != null && String(row[legacyCodeKey]).trim()) {
    throw new Error(`${label} must be chosen again (legacy code values are no longer valid).`)
  }
  return requiredId(row[idKey], label)
}

export function validateMiscBook(misc) {
  const next = emptyMiscBook()

  next.lrv = asArray(misc?.lrv).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'LRV name'),
    typeId: enumId(row, 'typeId', 'typeCode', 'LRV type'),
    explosiveTypeId: enumId(row, 'explosiveTypeId', 'explosiveTypeCode', 'Explosive type'),
    rangeM: optionalNumber(row.rangeM, 'Range', { min: 0 }),
    payload: optionalNumber(row.payload, 'Payload'),
    cepM: optionalNumber(row.cepM, 'CEP', { min: 0 }),
    speedMps: optionalNumber(row.speedMps, 'Speed', { min: 0 }),
    sskp: optionalNumber(row.sskp, 'SSKP', { min: 0, max: 1 }),
  }))
  uniqueNames(next.lrv, 'LRV')

  next.radars = asArray(misc?.radars).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'Radar name'),
    radarTypeId: requiredId(row.radarTypeId, 'Radar type'),
    frequencyBandId: requiredId(row.frequencyBandId, 'Frequency band'),
    elevationCoverageDeg: optionalNumber(row.elevationCoverageDeg, 'Elevation coverage'),
    maxHeightM: optionalNumber(row.maxHeightM, 'Max height', { min: 0 }),
    maxRangeM: optionalNumber(row.maxRangeM, 'Max range', { min: 0 }),
    recuperable: flag(row.recuperable),
    mobile: flag(row.mobile),
  }))
  uniqueNames(next.radars, 'radar')

  next.sagw = asArray(misc?.sagw).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'SAGW name'),
    detectionRangeM: optionalNumber(row.detectionRangeM, 'Detection range', { min: 0 }),
    engageRangeM: optionalNumber(row.engageRangeM, 'Engage range', { min: 0 }),
    killRangeM: optionalNumber(row.killRangeM, 'Kill range', { min: 0 }),
    pkAbove3000: optionalNumber(row.pkAbove3000, 'Kill probability above 3000 m', { min: 0, max: 1 }),
    pk1000To3000: optionalNumber(row.pk1000To3000, 'Kill probability 1000–3000 m', { min: 0, max: 1 }),
    pk300To1000: optionalNumber(row.pk300To1000, 'Kill probability 300–1000 m', { min: 0, max: 1 }),
    pkBelow300: optionalNumber(row.pkBelow300, 'Kill probability below 300 m', { min: 0, max: 1 }),
  }))
  uniqueNames(next.sagw, 'SAGW')

  next.uav = asArray(misc?.uav).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'UAV name'),
    typeId: requiredId(row.typeId, 'UAV type'),
    maxSpeedMps: optionalNumber(row.maxSpeedMps, 'Max speed', { min: 0 }),
    rangeM: optionalNumber(row.rangeM, 'Range', { min: 0 }),
    enduranceHours: optionalNumber(row.enduranceHours, 'Endurance', { min: 0 }),
    minAltitudeM: optionalNumber(row.minAltitudeM, 'Min altitude', { min: 0 }),
    maxAltitudeM: optionalNumber(row.maxAltitudeM, 'Max altitude', { min: 0 }),
    sensorRangeM: optionalNumber(row.sensorRangeM, 'Sensor range', { min: 0 }),
  }))
  uniqueNames(next.uav, 'UAV')

  next.ucav = asArray(misc?.ucav).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'UCAV name'),
    typeId: requiredId(row.typeId, 'UCAV type'),
    maxSpeedMps: optionalNumber(row.maxSpeedMps, 'Max speed', { min: 0 }),
    combatRangeM: optionalNumber(row.combatRangeM, 'Combat range', { min: 0 }),
    enduranceHours: optionalNumber(row.enduranceHours, 'Endurance', { min: 0 }),
    minAltitudeM: optionalNumber(row.minAltitudeM, 'Min altitude', { min: 0 }),
    maxAltitudeM: optionalNumber(row.maxAltitudeM, 'Max altitude', { min: 0 }),
    payload: optionalNumber(row.payload, 'Payload'),
    sensorRangeM: optionalNumber(row.sensorRangeM, 'Sensor range', { min: 0 }),
  }))
  uniqueNames(next.ucav, 'UCAV')

  return next
}
