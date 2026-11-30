/**
 * Air Standard Data — Phase 0 logical book stored on standard ORBAT metadata.std.air.
 * Field names match the future std_* tables (see docs/AIR-STANDARD-DATA-SCHEMA.docx).
 */

export const AIRBASE_CODE = 'AIRBASE'

/** Temporary choice lists until enum seeds are used everywhere. Codes mirror planned enum keys. */
export const AIRCRAFT_CATEGORIES = Object.freeze([
  { code: 'FIGHTER', label: 'Fighter' },
  { code: 'BOMBER', label: 'Bomber' },
  { code: 'TRANSPORT', label: 'Transport' },
  { code: 'HELICOPTER', label: 'Helicopter' },
  { code: 'AWACS', label: 'AWACS' },
  { code: 'UAV', label: 'UAV' },
  { code: 'TRAINER', label: 'Trainer' },
  { code: 'OTHER', label: 'Other' },
])

export const AIRCRAFT_SUB_TYPES = Object.freeze([
  { code: 'MULTIROLE', label: 'Multirole' },
  { code: 'INTERCEPTOR', label: 'Interceptor' },
  { code: 'STRIKE', label: 'Strike' },
  { code: 'ATTACK', label: 'Attack' },
  { code: 'RECONNAISSANCE', label: 'Reconnaissance' },
  { code: 'TANKER', label: 'Tanker' },
  { code: 'UTILITY', label: 'Utility' },
  { code: 'OTHER', label: 'Other' },
])

export const AIRCRAFT_ROLES = Object.freeze([
  { code: 'INTERCEPT', label: 'Intercept' },
  { code: 'CAP', label: 'CAP' },
  { code: 'CAS', label: 'CAS' },
  { code: 'BAI', label: 'Battlefield air interdiction' },
  { code: 'SEAD', label: 'SEAD' },
  { code: 'STRIKE', label: 'Deep strike' },
  { code: 'ESCORT', label: 'Escort' },
  { code: 'TRANSPORT', label: 'Transport' },
  { code: 'RECONNAISSANCE', label: 'Reconnaissance' },
  { code: 'OTHER', label: 'Other' },
])

export function emptyAirBook() {
  return {
    aircraft: [],
    weapons: [],
    holdings: { aircraft: [], weapons: [] },
    compat: [],
    configs: [],
    aircraftAllotments: [],
    weaponAllotments: [],
  }
}

export function airFromMetadata(metadata) {
  const raw = metadata?.std?.air
  if (!raw || typeof raw !== 'object') return emptyAirBook()
  return {
    ...emptyAirBook(),
    ...raw,
    holdings: {
      aircraft: Array.isArray(raw.holdings?.aircraft) ? raw.holdings.aircraft : [],
      weapons: Array.isArray(raw.holdings?.weapons) ? raw.holdings.weapons : [],
    },
    aircraft: Array.isArray(raw.aircraft) ? raw.aircraft : [],
    weapons: Array.isArray(raw.weapons) ? raw.weapons : [],
    compat: Array.isArray(raw.compat) ? raw.compat : [],
    configs: Array.isArray(raw.configs) ? raw.configs : [],
    aircraftAllotments: Array.isArray(raw.aircraftAllotments) ? raw.aircraftAllotments : [],
    weaponAllotments: Array.isArray(raw.weaponAllotments) ? raw.weaponAllotments : [],
  }
}

/** Merge air book into ORBAT metadata without dropping other keys. */
export function metadataWithAir(metadata, air) {
  const base = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  const std = base.std && typeof base.std === 'object' ? { ...base.std } : {}
  std.air = air
  base.std = std
  return base
}

export function uid(prefix = 'air') {
  const body = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return `${prefix}-${body}`
}

function same(a, b) {
  return String(a) === String(b)
}

function asQty(value, label = 'Quantity') {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${label} must be a whole number, zero or more.`)
  }
  return number
}

export function airbasesOf(nodes, nodeTypesById) {
  return (nodes || []).filter((node) => {
    const type = nodeTypesById.get(node.nodeTypeId) || nodeTypesById.get(Number(node.nodeTypeId))
    return type?.code === AIRBASE_CODE
  })
}

export function holdingQty(holdings, typeId) {
  const row = (holdings || []).find((item) => same(item.typeId, typeId))
  return row ? Number(row.quantity || 0) : 0
}

export function allottedQty(allotments, typeId, airbaseNodeId = null) {
  return (allotments || [])
    .filter((row) => same(row.typeId, typeId) && (airbaseNodeId == null || same(row.airbaseNodeId, airbaseNodeId)))
    .reduce((sum, row) => sum + Number(row.quantity || 0), 0)
}

export function remainingPool(holdings, allotments, typeId) {
  return Math.max(0, holdingQty(holdings, typeId) - allottedQty(allotments, typeId))
}

export function allottedAircraftAtBase(air, airbaseNodeId) {
  return (air.aircraftAllotments || [])
    .filter((row) => same(row.airbaseNodeId, airbaseNodeId))
    .reduce((sum, row) => sum + Number(row.quantity || 0), 0)
}

/** Hostable aircraft count. Missing or ≤0 means this base cannot take any aircraft. */
export function aircraftCapacityOf(node) {
  const value = Number(node?.aircraft_capacity)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

export function hasAircraftCapacity(node) {
  return aircraftCapacityOf(node) > 0
}

/**
 * Max of this aircraft type that may sit at this base: side pool left + already here,
 * and not more than remaining base capacity.
 */
export function maxAircraftAllotment(air, node, typeId) {
  const here = allottedQty(air.aircraftAllotments, typeId, node.id)
  const owned = holdingQty(air.holdings.aircraft, typeId)
  const elsewhere = allottedQty(air.aircraftAllotments, typeId) - here
  const poolMax = Math.max(0, owned - elsewhere)
  const capacity = aircraftCapacityOf(node)
  if (capacity <= 0) return 0
  const othersHere = allottedAircraftAtBase(air, node.id) - here
  const capacityMax = Math.max(0, capacity - othersHere)
  return Math.min(poolMax, capacityMax)
}

/** Throws if any airbase has more aircraft allotted than its capacity. */
export function assertAllotmentsFitCapacity(air, nodes) {
  const byId = new Map((nodes || []).map((node) => [String(node.id), node]))
  const totals = new Map()
  ;(air.aircraftAllotments || []).forEach((row) => {
    const key = String(row.airbaseNodeId)
    totals.set(key, (totals.get(key) || 0) + Number(row.quantity || 0))
  })
  totals.forEach((qty, nodeId) => {
    if (qty <= 0) return
    const node = byId.get(nodeId)
    const capacity = aircraftCapacityOf(node)
    if (capacity <= 0) {
      throw new Error(`${node?.name || 'Airbase'} has no aircraft capacity, so aircraft cannot be allotted there.`)
    }
    if (qty > capacity) {
      throw new Error(`${node?.name || 'Airbase'} allows ${capacity} aircraft but ${qty} are allotted.`)
    }
  })
}

export function setHolding(list, typeId, quantity) {
  const qty = asQty(quantity)
  const next = (list || []).filter((row) => !same(row.typeId, typeId))
  if (qty === 0) return next
  next.push({ id: uid('hold'), typeId, quantity: qty })
  return next
}

export function setAllotment(list, airbaseNodeId, typeId, quantity) {
  const qty = asQty(quantity)
  const next = (list || []).filter((row) => !(same(row.airbaseNodeId, airbaseNodeId) && same(row.typeId, typeId)))
  if (qty === 0) return next
  next.push({ id: uid('alot'), airbaseNodeId, typeId, quantity: qty })
  return next
}

export function assertHoldingsCoverAllotments(holdings, allotments, label) {
  const typeIds = new Set([
    ...(holdings || []).map((row) => String(row.typeId)),
    ...(allotments || []).map((row) => String(row.typeId)),
  ])
  typeIds.forEach((typeId) => {
    const owned = holdingQty(holdings, typeId)
    const used = allottedQty(allotments, typeId)
    if (used > owned) {
      throw new Error(`${label}: ${used} allotted but only ${owned} held.`)
    }
  })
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

export function hasCompat(air, aircraftId, weaponId) {
  return (air.compat || []).some((row) => same(row.aircraftId, aircraftId) && same(row.weaponId, weaponId))
}

export function validateAirBook(air) {
  const aircraftIds = new Set((air.aircraft || []).map((row) => String(row.id)))
  const weaponIds = new Set((air.weapons || []).map((row) => String(row.id)))
  const aircraftNames = new Set()
  ;(air.aircraft || []).forEach((row) => {
    if (!row.name?.trim()) throw new Error('Aircraft name is required.')
    const key = String(row.name).trim().toLowerCase()
    if (aircraftNames.has(key)) throw new Error(`Duplicate aircraft name: ${row.name}`)
    aircraftNames.add(key)
  })

  assertHoldingsCoverAllotments(air.holdings.aircraft, air.aircraftAllotments, 'Aircraft')
  assertHoldingsCoverAllotments(air.holdings.weapons, air.weaponAllotments, 'Weapons')

  ;(air.holdings.aircraft || []).forEach((row) => {
    if (!aircraftIds.has(String(row.typeId))) throw new Error('Aircraft holding references an unknown aircraft type.')
  })
  ;(air.holdings.weapons || []).forEach((row) => {
    if (weaponIds.size && !weaponIds.has(String(row.typeId))) {
      throw new Error('Weapon holding references an unknown weapon.')
    }
  })

  const configKeys = new Set()
  ;(air.configs || []).forEach((row) => {
    if (!aircraftIds.has(String(row.aircraftId))) throw new Error('Weapon config references an unknown aircraft.')
    if (weaponIds.size && !weaponIds.has(String(row.weaponId))) throw new Error('Weapon config references an unknown weapon.')
    if (!hasCompat(air, row.aircraftId, row.weaponId)) {
      throw new Error('Weapon config requires a compatibility row for that aircraft and weapon.')
    }
    asQty(row.quantity, 'Config quantity')
    if (Number(row.quantity) < 1) throw new Error('Config quantity must be at least 1.')
    const key = `${row.aircraftId}:${row.weaponId}`
    if (configKeys.has(key)) throw new Error('The same weapon cannot be configured twice on one aircraft.')
    configKeys.add(key)
  })
  return air
}
