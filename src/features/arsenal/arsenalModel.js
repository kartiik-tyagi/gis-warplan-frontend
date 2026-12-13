/**
 * Shared service arsenal — Phase 0 on standard ORBAT metadata.std.arsenal.
 * See docs/LAND-STANDARD-DATA-SCHEMA.docx. Services: AIR | LAND | NAVAL.
 *
 * Weapon categories are enum lists (air-weapon-category, land-weapon-category,
 * naval-weapon-category), not part of the arsenal metadata. Weapons keep `categoryId`
 * pointing at the enum id. Land weapons also carry `armTypeId` (land-arm-type enum id).
 */

const CATEGORY_LIST_KEYS = Object.freeze({
  AIR: 'air-weapon-category',
  LAND: 'land-weapon-category',
  NAVAL: 'naval-weapon-category',
})

/** Enum list key for the weapon categories of a service. */
export function categoryListKey(service) {
  return CATEGORY_LIST_KEYS[String(service).toUpperCase()] || CATEGORY_LIST_KEYS.AIR
}

export const FORCE_SERVICES = Object.freeze([
  { code: 'AIR', label: 'Air' },
  { code: 'LAND', label: 'Land' },
  { code: 'NAVAL', label: 'Naval' },
])

export function emptyArsenal() {
  return { categories: [], weapons: [] }
}

export function arsenalFromMetadata(metadata) {
  const raw = metadata?.std?.arsenal
  if (!raw || typeof raw !== 'object') return emptyArsenal()
  // Legacy `categories` are ignored: categories now live in the enum catalog.
  return {
    categories: [],
    weapons: Array.isArray(raw.weapons) ? raw.weapons : [],
  }
}

export function metadataWithArsenal(metadata, arsenal) {
  const base = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  const std = base.std && typeof base.std === 'object' ? { ...base.std } : {}
  std.arsenal = arsenal
  base.std = std
  return base
}

export function uid(prefix = 'ars') {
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

export function weaponsForService(arsenal, service) {
  return (arsenal?.weapons || []).filter((row) => same(row.service, service))
}

export function weaponById(arsenal, id) {
  return (arsenal?.weapons || []).find((row) => same(row.id, id)) || null
}

function asNonNeg(value, label) {
  if (value === '' || value == null) return 0
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`${label} must be zero or more.`)
  }
  return number
}

/**
 * Legacy metadata.std.air.weapons used to be promoted into the arsenal together with generated
 * categories. Categories are enum rows now and cannot be created offline, so nothing is promoted:
 * the arsenal is returned as stored and `airWeaponsFromBooks` keeps falling back to air.weapons.
 */
export function promoteAirWeaponsToArsenal(metadata) {
  return { arsenal: arsenalFromMetadata(metadata), migrated: false }
}

/**
 * Resolve weapons list for Air UI: arsenal AIR weapons, else legacy air.weapons.
 * `categoryChoices` are the air-weapon-category enum choices used to label `type`.
 */
export function airWeaponsFromBooks(air, arsenal, categoryChoices = []) {
  const fromArsenal = weaponsForService(arsenal, 'AIR')
  if (fromArsenal.length) {
    return fromArsenal.map((row) => ({
      id: row.id,
      name: row.name,
      type: (categoryChoices || []).find((choice) => same(choice.id, row.categoryId))?.label || row.props?.legacyType || '',
      categoryId: row.categoryId,
      weight: row.props?.weight ?? null,
      sskp: row.props?.sskp ?? null,
      cep: row.props?.cep ?? null,
      rep: row.props?.rep ?? null,
      dep: row.props?.dep ?? null,
      _arsenal: true,
    }))
  }
  return Array.isArray(air?.weapons) ? air.weapons : []
}

function positiveId(value) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : null
}

/**
 * Only weapons are persisted. `categoryId` must be a category enum id. LAND weapons also need
 * `armTypeId` (land-arm-type enum id). Existing categories in the payload are dropped.
 */
export function validateArsenal(arsenal) {
  const weapons = Array.isArray(arsenal?.weapons) ? arsenal.weapons : []
  const names = new Set()
  weapons.forEach((row) => {
    if (!row.name?.trim()) throw new Error('Weapon name is required.')
    if (!['AIR', 'LAND', 'NAVAL'].includes(String(row.service))) {
      throw new Error('Weapon service must be AIR, LAND, or NAVAL.')
    }
    if (positiveId(row.categoryId) == null) throw new Error(`Weapon "${row.name}" requires a category.`)
    if (row.service === 'LAND') {
      if (row.props?.potential == null && row.props?.oli == null && row.props?.wei == null) {
        throw new Error(`Land weapon "${row.name}" requires potential (OLI/WEI).`)
      }
      if (positiveId(row.armTypeId) == null) throw new Error(`Land weapon "${row.name}" requires an arm type.`)
    }
    const key = `${row.service}:${String(row.name).trim().toLowerCase()}`
    if (names.has(key)) throw new Error(`Duplicate weapon name for ${row.service}: ${row.name}`)
    names.add(key)
  })
  const next = weapons.map((row) => {
    // eslint-disable-next-line no-unused-vars
    const { armType, ...rest } = row
    const base = { ...rest, categoryId: positiveId(row.categoryId) }
    if (String(row.service) !== 'LAND') return base
    const potential = asNonNeg(row.props?.potential ?? row.props?.oli ?? row.props?.wei, 'Weapon potential')
    return { ...base, armTypeId: positiveId(row.armTypeId), props: { potential } }
  })
  return { categories: [], weapons: next }
}

export function weaponDependents(air, land, weaponId) {
  const dependents = []
  ;(air?.configs || []).forEach((row) => {
    if (same(row.weaponId, weaponId)) dependents.push(`Air config on aircraft ${row.aircraftId}`)
  })
  ;(air?.compat || []).forEach((row) => {
    if (same(row.weaponId, weaponId)) dependents.push(`Air compatibility row`)
  })
  ;(land?.unitResources || []).forEach((row) => {
    ;(row.weapons || []).forEach((w) => {
      if (same(w.weaponId, weaponId)) dependents.push(`Land unit resource ${row.unitType || row.id}`)
    })
  })
  return dependents
}
