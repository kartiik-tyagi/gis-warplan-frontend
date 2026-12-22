/**
 * Land Standard Data — Phase 0 on standard ORBAT metadata.std.land.
 * See docs/LAND-STANDARD-DATA-SCHEMA.docx.
 */

export const DISTANCE_FIELDS = Object.freeze([
  { key: 'detectionRangeM', unitKey: 'detectionRangeUnit', label: 'Detection Range' },
  { key: 'engagementRangeM', unitKey: 'engagementRangeUnit', label: 'Engagement Range' },
  { key: 'frontageM', unitKey: 'frontageUnit', label: 'Frontage' },
  { key: 'depthM', unitKey: 'depthUnit', label: 'Depth' },
])

export const SPEED_FIELDS = Object.freeze([
  { key: 'speedDayMps', unitKey: 'speedDayUnit', label: 'Speed Day' },
  { key: 'speedNightMps', unitKey: 'speedNightUnit', label: 'Speed Night' },
])

export const COUNT_FIELDS = Object.freeze([
  { key: 'aVehicles', label: 'A Vehicles' },
  { key: 'bVehicles', label: 'B Vehicles' },
  { key: 'otherVehicles', label: 'Other Vehicles' },
])

export function emptyLandBook() {
  return {
    unitResources: [],
    nodeTypeResources: [],
    operations: [],
  }
}

export function landFromMetadata(metadata) {
  const raw = metadata?.std?.land
  if (!raw || typeof raw !== 'object') return emptyLandBook()
  return {
    ...raw,
    unitResources: Array.isArray(raw.unitResources) ? raw.unitResources : [],
    nodeTypeResources: Array.isArray(raw.nodeTypeResources) ? raw.nodeTypeResources : [],
    operations: Array.isArray(raw.operations) ? raw.operations : [],
  }
}

/** Default standard resources for a land node type. Distances are metres and speeds are m/s. */
export function defaultNodeResources(nodeTypeId) {
  return {
    id: `ntr-${nodeTypeId}`,
    nodeTypeId: Number(nodeTypeId),
    detectionRangeM: 0,
    detectionRangeUnit: 'KM',
    engagementRangeM: 0,
    engagementRangeUnit: 'KM',
    speedDayMps: 0,
    speedDayUnit: 'KMH',
    speedNightMps: 0,
    speedNightUnit: 'KMH',
    frontageM: 0,
    frontageUnit: 'KM',
    depthM: 0,
    depthUnit: 'KM',
    aVehicles: 0,
    bVehicles: 0,
    otherVehicles: 0,
    forcePotentialExtra: 0,
    weapons: [],
  }
}

export function resourceForNodeType(land, nodeTypeId) {
  if (nodeTypeId == null || nodeTypeId === '') return null
  const saved = (land?.nodeTypeResources || []).find((row) => same(row.nodeTypeId, nodeTypeId))
  return normalizeNodeResources(saved ? { ...defaultNodeResources(nodeTypeId), ...saved } : defaultNodeResources(nodeTypeId))
}

export function copyNodeResources(resources) {
  const copy = normalizeNodeResources(resources || defaultNodeResources(''))
  return {
    ...copy,
    weapons: (copy.weapons || []).map((row) => ({ ...row })),
  }
}

export function normalizeNodeResources(row) {
  const source = row && typeof row === 'object' ? row : {}
  const number = (value) => {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
  }
  const extra = source.forcePotentialExtra ?? source.resourcePotential
  return {
    ...source,
    detectionRangeM: number(source.detectionRangeM),
    detectionRangeUnit: source.detectionRangeUnit || 'KM',
    engagementRangeM: number(source.engagementRangeM),
    engagementRangeUnit: source.engagementRangeUnit || 'KM',
    speedDayMps: number(source.speedDayMps),
    speedDayUnit: source.speedDayUnit || 'KMH',
    speedNightMps: number(source.speedNightMps),
    speedNightUnit: source.speedNightUnit || 'KMH',
    frontageM: number(source.frontageM),
    frontageUnit: source.frontageUnit || 'KM',
    depthM: number(source.depthM),
    depthUnit: source.depthUnit || 'KM',
    aVehicles: number(source.aVehicles),
    bVehicles: number(source.bVehicles),
    otherVehicles: number(source.otherVehicles),
    forcePotentialExtra: number(extra),
    weapons: Array.isArray(source.weapons)
      ? source.weapons.filter((item) => item?.weaponId).map((item) => ({
        weaponId: item.weaponId,
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
      }))
      : [],
  }
}

export function metadataWithLand(metadata, land) {
  const base = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  const std = base.std && typeof base.std === 'object' ? { ...base.std } : {}
  std.land = land
  base.std = std
  return base
}

export function uid(prefix = 'land') {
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

function asNonNeg(value, label) {
  if (value === '' || value == null) return 0
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`${label} must be zero or more.`)
  }
  return number
}

function asPositiveInt(value, label) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${label} must be a whole number of at least 1.`)
  }
  return number
}

/** One row per weapon id; duplicates are rejected (do not merge silently). */
export function assertUniqueResourceWeapons(weapons) {
  const seen = new Set()
  ;(weapons || []).forEach((row) => {
    if (!row?.weaponId) throw new Error('Each weapon row needs a weapon.')
    const key = String(row.weaponId)
    if (seen.has(key)) {
      throw new Error('The same weapon cannot appear twice. Change quantity on the existing row instead.')
    }
    seen.add(key)
    asPositiveInt(row.quantity, 'Weapon quantity')
  })
  return weapons || []
}

/** Resource template for a land-unit-type enum id. */
export function resourceForUnitType(land, unitTypeId) {
  if (unitTypeId == null || unitTypeId === '') return null
  return (land?.unitResources || []).find((row) => same(row.unitTypeId, unitTypeId)) || null
}

/**
 * @param {object} land
 * @param {{ weapons?: Array<{ id: string, service?: string }> } | null} [arsenal]
 */
export function validateLandBook(land, arsenal = null, landServiceId = null) {
  const next = {
    ...(land && typeof land === 'object' ? land : {}),
    unitResources: Array.isArray(land?.unitResources) ? land.unitResources : [],
    nodeTypeResources: Array.isArray(land?.nodeTypeResources) ? land.nodeTypeResources : [],
    operations: Array.isArray(land?.operations) ? land.operations : [],
  }
  const landWeaponIds = new Set(
    (arsenal?.weapons || [])
      .filter((row) => landServiceId == null || String(row.service) === String(landServiceId))
      .map((row) => String(row.id)),
  )

  const nodeTypeSeen = new Set()
  next.nodeTypeResources = next.nodeTypeResources.map((row) => {
    if (row?.nodeTypeId == null || row.nodeTypeId === '') throw new Error('Unit resource requires a land node type.')
    const typeKey = String(row.nodeTypeId)
    if (nodeTypeSeen.has(typeKey)) throw new Error('Duplicate unit resource for this land node type.')
    nodeTypeSeen.add(typeKey)
    const normalized = normalizeNodeResources(row)
    ;[...DISTANCE_FIELDS, ...SPEED_FIELDS, ...COUNT_FIELDS].forEach((field) => {
      const value = row[field.key]
      if (value != null && value !== '') asNonNeg(value, field.label)
    })
    asNonNeg(normalized.forcePotentialExtra, 'Additional Force Potential')
    const weapons = assertUniqueResourceWeapons(normalized.weapons)
    if (arsenal) {
      weapons.forEach((weapon) => {
        if (!landWeaponIds.has(String(weapon.weaponId))) {
          throw new Error(`Weapon is missing from the LAND arsenal (id ${weapon.weaponId}).`)
        }
      })
    }
    const { unitType, ...rest } = normalized
    return { ...rest, nodeTypeId: Number(row.nodeTypeId), weapons }
  })

  // Legacy rows keyed by the Land Unit Type enum are kept unchanged and are no longer used.

  const opNames = new Set()
  next.operations.forEach((row) => {
    if (!row.name?.trim()) throw new Error('Land operation name is required.')
    if (!row.operationTypeId) throw new Error('Land operation type is required.')
    const nameKey = String(row.name).trim().toLowerCase()
    if (opNames.has(nameKey)) throw new Error(`Duplicate land operation name: ${row.name}`)
    opNames.add(nameKey)
  })

  return next
}

/** Own force potential: weapon OLI/WEI times quantity, plus the additional amount. */
export function ownForcePotential(resources, arsenal) {
  if (!resources) return 0
  const normalized = normalizeNodeResources(resources)
  return resourceWeaponsPotential(normalized.weapons, arsenal) + normalized.forcePotentialExtra
}

export function weaponPotentialOf(weapon) {
  const pot = Number(weapon?.props?.potential ?? weapon?.props?.oli ?? weapon?.props?.wei ?? 0)
  return Number.isFinite(pot) && pot >= 0 ? pot : 0
}

/** Per-row and total weapons contribution for a resource draft (live UI). */
export function resourceWeaponsPotentialBreakdown(weapons, arsenal) {
  const rows = (weapons || []).map((row) => {
    const weapon = (arsenal?.weapons || []).find((item) => String(item.id) === String(row.weaponId))
    const unit = weaponPotentialOf(weapon)
    const qty = Math.max(0, Number(row.quantity) || 0)
    return {
      weaponId: row.weaponId,
      name: weapon?.name || '',
      unit,
      qty,
      subtotal: unit * qty,
    }
  })
  const weaponsTotal = rows.reduce((sum, row) => sum + row.subtotal, 0)
  return { rows, weaponsTotal }
}

/** Live preview: weapons contribution for a resource draft. */
export function resourceWeaponsPotential(weapons, arsenal) {
  return resourceWeaponsPotentialBreakdown(weapons, arsenal).weaponsTotal
}
