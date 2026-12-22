/** Speed units offered on Standard Data forms. Backend always stores m/s. */
export const SPEED_UNITS = Object.freeze([
  { id: 'KMH', label: 'Km/H' },
  { id: 'MPS', label: 'M/S' },
  { id: 'KNOT', label: 'Knots' },
  { id: 'MACH', label: 'Mach' },
])

export const DEFAULT_SPEED_UNIT = 'KMH'

/** ISA sea-level speed of sound, used for Mach ↔ m/s. */
export const MACH_MPS = 340.29

const KNOT_MPS = 1852 / 3600

export function speedUnitOrDefault(unit) {
  return SPEED_UNITS.some((item) => item.id === unit) ? unit : DEFAULT_SPEED_UNIT
}

/** Half-up rounding to two decimal places. */
export function roundSpeed(value) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round((number + Number.EPSILON) * 100) / 100
}

export function formatSpeed(value) {
  const rounded = roundSpeed(value)
  return rounded == null ? '' : rounded.toFixed(2)
}

export function toMps(value, unit) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  switch (speedUnitOrDefault(unit)) {
    case 'MPS':
      return number
    case 'KNOT':
      return number * KNOT_MPS
    case 'MACH':
      return number * MACH_MPS
    case 'KMH':
    default:
      return number / 3.6
  }
}

export function fromMps(mps, unit) {
  if (mps === '' || mps == null) return ''
  const number = Number(mps)
  if (!Number.isFinite(number)) return ''
  let shown
  switch (speedUnitOrDefault(unit)) {
    case 'MPS':
      shown = number
      break
    case 'KNOT':
      shown = number / KNOT_MPS
      break
    case 'MACH':
      shown = number / MACH_MPS
      break
    case 'KMH':
    default:
      shown = number * 3.6
      break
  }
  return formatSpeed(shown)
}

/** Distance units offered on land resource forms. Backend always stores metres. */
export const DISTANCE_UNITS = Object.freeze([
  { id: 'M', label: 'Metres' },
  { id: 'KM', label: 'Kilometres' },
  { id: 'MI', label: 'Miles' },
  { id: 'NMI', label: 'Nautical Miles' },
])

export const DEFAULT_DISTANCE_UNIT = 'KM'

const METRES_PER_DISTANCE_UNIT = Object.freeze({
  M: 1,
  KM: 1000,
  MI: 1609.344,
  NMI: 1852,
})

export function distanceUnitOrDefault(unit) {
  return DISTANCE_UNITS.some((item) => item.id === unit) ? unit : DEFAULT_DISTANCE_UNIT
}

export function toMetres(value, unit) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return number * METRES_PER_DISTANCE_UNIT[distanceUnitOrDefault(unit)]
}

export function fromMetres(metres, unit) {
  if (metres === '' || metres == null) return ''
  const number = Number(metres)
  if (!Number.isFinite(number)) return ''
  return trimNumber(number / METRES_PER_DISTANCE_UNIT[distanceUnitOrDefault(unit)])
}

export function metresToKm(metres) {
  if (metres === '' || metres == null) return ''
  const number = Number(metres)
  if (!Number.isFinite(number)) return ''
  return trimNumber(number / 1000)
}

export function kmToMetres(km) {
  if (km === '' || km == null) return null
  const number = Number(km)
  if (!Number.isFinite(number)) return null
  return number * 1000
}

function trimNumber(value) {
  const rounded = Math.round(value * 1e6) / 1e6
  return String(rounded)
}
