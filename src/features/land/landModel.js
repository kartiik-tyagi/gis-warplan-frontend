/**
 * Land Standard Data — Phase 0 on standard ORBAT metadata.std.land.
 * See docs/LAND-STANDARD-DATA-SCHEMA.docx.
 */

export function emptyLandBook() {
  return {
    unitResources: [],
    operations: [],
  }
}

export function landFromMetadata(metadata) {
  const raw = metadata?.std?.land
  if (!raw || typeof raw !== 'object') return emptyLandBook()
  return {
    unitResources: Array.isArray(raw.unitResources) ? raw.unitResources : [],
    operations: Array.isArray(raw.operations) ? raw.operations : [],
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
    unitResources: Array.isArray(land?.unitResources) ? land.unitResources : [],
    operations: Array.isArray(land?.operations) ? land.operations : [],
  }

  const landWeaponIds = new Set(
    (arsenal?.weapons || [])
      .filter((row) => landServiceId == null || String(row.service) === String(landServiceId))
      .map((row) => String(row.id)),
  )

  const typeSeen = new Set()
  next.unitResources = next.unitResources.map((row) => {
    if (!row.unitTypeId) throw new Error('Unit resource requires a land unit type.')
    const key = String(row.unitTypeId)
    if (typeSeen.has(key)) throw new Error('Duplicate unit resource for this land unit type.')
    typeSeen.add(key)
    ;['detectionRange', 'engagementRange', 'speedDay', 'speedNight', 'frontage', 'depth', 'aVehicles', 'bVehicles', 'otherVehicles', 'resourcePotential']
      .forEach((field) => {
        if (row[field] != null && row[field] !== '') asNonNeg(row[field], field)
      })
    const weapons = assertUniqueResourceWeapons(row.weapons || [])
    if (arsenal) {
      weapons.forEach((w) => {
        if (!landWeaponIds.has(String(w.weaponId))) {
          throw new Error(`Weapon is missing from the LAND arsenal (id ${w.weaponId}).`)
        }
      })
    }
    // eslint-disable-next-line no-unused-vars
    const { unitType, ...rest } = row
    return {
      ...rest,
      unitTypeId: Number(row.unitTypeId),
      resourcePotential: asNonNeg(row.resourcePotential, 'OLI/WEI'),
      weapons: weapons.map((w) => ({
        weaponId: w.weaponId,
        quantity: asPositiveInt(w.quantity, 'Weapon quantity'),
      })),
    }
  })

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
