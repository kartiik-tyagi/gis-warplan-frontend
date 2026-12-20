/**
 * Miscellaneous Standard Data — Phase 0 on standard ORBAT metadata.std.misc.
 * Catalogues: LRV, radar, SAGW, UAV, UCAV.
 * Enum-backed fields store numeric enum ids.
 * Range fields on LRV / UAV / UCAV are stored in metres. Speed is stored in m/s.
 * Payload is stored in kg. Quantity is the standard holding for later planning.
 * Bases are no longer stored here; use the lrv-base enum list in Enum Management.
 */

import { formError, requiredError } from '../../shared/lib/formErrors'
import { DEFAULT_SPEED_UNIT, speedUnitOrDefault } from '../../shared/lib/units'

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
    book[key] = asArray(raw[key]).map((row) => ({
      ...row,
      quantity: row?.quantity == null || row.quantity === '' ? 0 : row.quantity,
    }))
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
  if (!Number.isFinite(number)) throw new Error(formError(`${label} must be a number.`))
  if (min != null && number < min) throw new Error(formError(`${label} must be at least ${min}.`))
  if (max != null && number > max) throw new Error(formError(`${label} must be at most ${max}.`))
  return number
}

function requiredNumber(value, label, bounds) {
  const number = optionalNumber(value, label, bounds)
  if (number == null) throw new Error(requiredError(label))
  return number
}

function requiredId(value, label) {
  const number = requiredNumber(value, label)
  if (!Number.isInteger(number) || number <= 0) throw new Error(requiredError(label))
  return number
}

function requiredText(value, label) {
  const text = String(value ?? '').trim()
  if (!text) throw new Error(requiredError(label))
  return text
}

function requiredQuantity(value) {
  if (value == null || value === '') return 0
  const number = requiredNumber(value, 'Quantity', { min: 0 })
  if (!Number.isInteger(number)) throw new Error(formError('Quantity must be a whole number.'))
  return number
}

function uniqueNames(rows, label) {
  const seen = new Set()
  rows.forEach((row) => {
    const key = String(row.name).trim().toLowerCase()
    if (seen.has(key)) throw new Error(formError(`Duplicate ${label} name: ${row.name}`))
    seen.add(key)
  })
}

function flag(value) {
  return Boolean(value)
}

function enumId(row, idKey, legacyCodeKey, label) {
  if (row[idKey] != null && row[idKey] !== '') return requiredId(row[idKey], label)
  if (row[legacyCodeKey] != null && String(row[legacyCodeKey]).trim()) {
    throw new Error(formError(`${label} must be chosen again.`))
  }
  return requiredId(row[idKey], label)
}

function speedFields(row) {
  const speedMps = optionalNumber(row.speedMps ?? row.maxSpeedMps, 'Speed', { min: 0 })
  return {
    speedUnit: speedUnitOrDefault(row.speedUnit || DEFAULT_SPEED_UNIT),
    speedMps,
  }
}

export function validateMiscBook(misc) {
  const next = emptyMiscBook()

  next.lrv = asArray(misc?.lrv).map((row) => {
    const speed = speedFields({ ...row, speedMps: row.speedMps })
    return {
      id: row.id,
      name: requiredText(row.name, 'LRV name'),
      quantity: requiredQuantity(row.quantity),
      typeId: enumId(row, 'typeId', 'typeCode', 'Flight Profile'),
      explosiveTypeId: enumId(row, 'explosiveTypeId', 'explosiveTypeCode', 'Explosive Type'),
      launchPlatformId: requiredId(row.launchPlatformId, 'Launch Platform'),
      rangeM: optionalNumber(row.rangeM, 'Range', { min: 0 }),
      payload: optionalNumber(row.payload, 'Payload', { min: 0 }),
      cepM: optionalNumber(row.cepM, 'CEP', { min: 0 }),
      speedMps: speed.speedMps,
      speedUnit: speed.speedUnit,
      sskp: optionalNumber(row.sskp, 'SSKP', { min: 0, max: 1 }),
    }
  })
  uniqueNames(next.lrv, 'LRV')

  next.radars = asArray(misc?.radars).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'Radar name'),
    quantity: requiredQuantity(row.quantity),
    radarTypeId: requiredId(row.radarTypeId, 'Radar Type'),
    frequencyBandId: requiredId(row.frequencyBandId, 'Frequency Band'),
    elevationCoverageDeg: optionalNumber(row.elevationCoverageDeg, 'Elevation Coverage'),
    maxHeightM: optionalNumber(row.maxHeightM, 'Max Height', { min: 0 }),
    maxRangeM: optionalNumber(row.maxRangeM, 'Max Range', { min: 0 }),
    antennaHeightM: optionalNumber(row.antennaHeightM, 'Antenna Height', { min: 0 }),
    recuperable: flag(row.recuperable),
    mobile: flag(row.mobile),
  }))
  uniqueNames(next.radars, 'radar')

  next.sagw = asArray(misc?.sagw).map((row) => ({
    id: row.id,
    name: requiredText(row.name, 'SAGW name'),
    quantity: requiredQuantity(row.quantity),
    detectionRangeM: optionalNumber(row.detectionRangeM, 'Detection Range', { min: 0 }),
    engageRangeM: optionalNumber(row.engageRangeM, 'Engagement Range', { min: 0 }),
    killRangeM: optionalNumber(row.killRangeM, 'Kill Range', { min: 0 }),
    pkAbove3000: optionalNumber(row.pkAbove3000, 'Kill Probability Above 3000 M', { min: 0, max: 1 }),
    pk1000To3000: optionalNumber(row.pk1000To3000, 'Kill Probability 1000–3000 M', { min: 0, max: 1 }),
    pk300To1000: optionalNumber(row.pk300To1000, 'Kill Probability 300–1000 M', { min: 0, max: 1 }),
    pkBelow300: optionalNumber(row.pkBelow300, 'Kill Probability Below 300 M', { min: 0, max: 1 }),
    antennaHeightM: optionalNumber(row.antennaHeightM, 'Antenna Height', { min: 0 }),
  }))
  uniqueNames(next.sagw, 'SAGW')

  next.uav = asArray(misc?.uav).map((row) => {
    const speed = speedFields({ ...row, speedMps: row.maxSpeedMps })
    return {
      id: row.id,
      name: requiredText(row.name, 'UAV name'),
      quantity: requiredQuantity(row.quantity),
      typeId: requiredId(row.typeId, 'UAV Type'),
      maxSpeedMps: speed.speedMps,
      speedUnit: speed.speedUnit,
      rangeM: optionalNumber(row.rangeM, 'Range', { min: 0 }),
      enduranceHours: optionalNumber(row.enduranceHours, 'Endurance', { min: 0 }),
      minAltitudeM: optionalNumber(row.minAltitudeM, 'Min Altitude', { min: 0 }),
      maxAltitudeM: optionalNumber(row.maxAltitudeM, 'Max Altitude', { min: 0 }),
      sensorRangeM: optionalNumber(row.sensorRangeM, 'Sensor Range', { min: 0 }),
    }
  })
  uniqueNames(next.uav, 'UAV')

  next.ucav = asArray(misc?.ucav).map((row) => {
    const speed = speedFields({ ...row, speedMps: row.maxSpeedMps })
    return {
      id: row.id,
      name: requiredText(row.name, 'UCAV name'),
      quantity: requiredQuantity(row.quantity),
      typeId: requiredId(row.typeId, 'UCAV Type'),
      explosiveTypeId: enumId(row, 'explosiveTypeId', 'explosiveTypeCode', 'Explosive Type'),
      maxSpeedMps: speed.speedMps,
      speedUnit: speed.speedUnit,
      combatRangeM: optionalNumber(row.combatRangeM, 'Combat Range', { min: 0 }),
      enduranceHours: optionalNumber(row.enduranceHours, 'Endurance', { min: 0 }),
      minAltitudeM: optionalNumber(row.minAltitudeM, 'Min Altitude', { min: 0 }),
      maxAltitudeM: optionalNumber(row.maxAltitudeM, 'Max Altitude', { min: 0 }),
      payload: optionalNumber(row.payload, 'Payload', { min: 0 }),
      sensorRangeM: optionalNumber(row.sensorRangeM, 'Sensor Range', { min: 0 }),
    }
  })
  uniqueNames(next.ucav, 'UCAV')

  return next
}

/** Field errors for one catalogue editor. Empty object means the row can be saved. */
export function catalogueFormErrors(kind, draft) {
  const errors = {}
  if (!String(draft?.name || '').trim()) errors.name = requiredError('Name')
  const quantity = draft?.quantity
  if (quantity === '' || quantity == null) errors.quantity = requiredError('Quantity')
  else if (!Number.isInteger(Number(quantity)) || Number(quantity) < 0) {
    errors.quantity = formError('Quantity must be a whole number zero or more.')
  }

  const needEnum = (field, label) => {
    if (!String(draft?.[field] || '').trim()) errors[field] = requiredError(label)
  }
  const checkNumber = (field, label, { min = null, max = null, integer = false } = {}) => {
    const value = draft?.[field]
    if (value === '' || value == null) return
    const number = Number(value)
    if (!Number.isFinite(number)) errors[field] = formError(`${label} must be a number.`)
    else if (integer && !Number.isInteger(number)) errors[field] = formError(`${label} must be a whole number.`)
    else if (min != null && number < min) errors[field] = formError(`${label} must be at least ${min}.`)
    else if (max != null && number > max) errors[field] = formError(`${label} must be at most ${max}.`)
  }

  if (kind === 'lrv') {
    needEnum('typeId', 'Flight Profile')
    needEnum('explosiveTypeId', 'Explosive Type')
    needEnum('launchPlatformId', 'Launch Platform')
    checkNumber('rangeKm', 'Range', { min: 0 })
    checkNumber('payload', 'Payload', { min: 0 })
    checkNumber('cepM', 'CEP', { min: 0 })
    checkNumber('speedValue', 'Speed', { min: 0 })
    checkNumber('sskp', 'SSKP', { min: 0, max: 1 })
  }
  if (kind === 'radars') {
    needEnum('radarTypeId', 'Radar Type')
    needEnum('frequencyBandId', 'Frequency Band')
    checkNumber('elevationCoverageDeg', 'Elevation Coverage')
    checkNumber('maxHeightM', 'Max Height', { min: 0 })
    checkNumber('maxRangeM', 'Max Range', { min: 0 })
    checkNumber('antennaHeightM', 'Antenna Height', { min: 0 })
  }
  if (kind === 'sagw') {
    checkNumber('detectionRangeM', 'Detection Range', { min: 0 })
    checkNumber('engageRangeM', 'Engagement Range', { min: 0 })
    checkNumber('killRangeM', 'Kill Range', { min: 0 })
    checkNumber('pkAbove3000', 'Kill Probability Above 3000 M', { min: 0, max: 1 })
    checkNumber('pk1000To3000', 'Kill Probability 1000-3000 M', { min: 0, max: 1 })
    checkNumber('pk300To1000', 'Kill Probability 300-1000 M', { min: 0, max: 1 })
    checkNumber('pkBelow300', 'Kill Probability Below 300 M', { min: 0, max: 1 })
    checkNumber('antennaHeightM', 'Antenna Height', { min: 0 })
  }
  if (kind === 'uav' || kind === 'ucav') {
    needEnum('typeId', kind === 'uav' ? 'UAV Type' : 'UCAV Type')
    if (kind === 'ucav') needEnum('explosiveTypeId', 'Explosive Type')
    checkNumber('speedValue', 'Max Speed', { min: 0 })
    checkNumber(kind === 'uav' ? 'rangeKm' : 'combatRangeKm', kind === 'uav' ? 'Range' : 'Combat Range', { min: 0 })
    checkNumber('enduranceHours', 'Endurance', { min: 0 })
    checkNumber('minAltitudeM', 'Min Altitude', { min: 0 })
    checkNumber('maxAltitudeM', 'Max Altitude', { min: 0 })
    if (kind === 'ucav') checkNumber('payload', 'Payload', { min: 0 })
    checkNumber('sensorRangeKm', 'Sensor Range', { min: 0 })
    const minAlt = draft?.minAltitudeM
    const maxAlt = draft?.maxAltitudeM
    if (minAlt !== '' && minAlt != null && maxAlt !== '' && maxAlt != null
      && Number.isFinite(Number(minAlt)) && Number.isFinite(Number(maxAlt))
      && Number(minAlt) > Number(maxAlt)) {
      errors.maxAltitudeM = formError('Max Altitude must be at least Min Altitude.')
    }
  }
  if ((kind === 'lrv' || kind === 'uav' || kind === 'ucav') && draft?.speedValue !== '' && draft?.speedValue != null) {
    if (!draft.speedUnit) errors.speedUnit = requiredError('Speed Unit')
  }
  return errors
}
