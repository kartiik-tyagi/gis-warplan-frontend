/**
 * Shared service arsenal — Phase 0 on standard ORBAT metadata.std.arsenal.
 * See docs/LAND-STANDARD-DATA-SCHEMA.docx. Weapons store Force service ids.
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

export const BOOK_LABELS = Object.freeze({
  AIR: 'Air',
  LAND: 'Land',
  NAVAL: 'Naval',
})

/** Enum list key for the weapon categories of an Air / Land / Naval book. */
export function categoryListKey(book) {
  return CATEGORY_LIST_KEYS[String(book).toUpperCase()] || CATEGORY_LIST_KEYS.AIR
}

export function forceServiceIdForBook(choices, book) {
  const label = BOOK_LABELS[String(book || '').toUpperCase()]
  if (!label) return null
  const row = (choices || []).find((item) => String(item.label || '').trim().toLowerCase() === label.toLowerCase())
  return row ? row.id : null
}

export function bookForForceService(choices, serviceId) {
  const row = (choices || []).find((item) => String(item.id) === String(serviceId))
  const label = String(row?.label || '').trim().toLowerCase()
  if (label === 'air') return 'AIR'
  if (label === 'land') return 'LAND'
  if (label === 'naval') return 'NAVAL'
  return ''
}

export function missingBookServiceMessage(book) {
  const label = BOOK_LABELS[String(book || '').toUpperCase()] || 'Air'
  return `Create Force service ${label} first.`
}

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
export function airWeaponsFromBooks(air, arsenal, categoryChoices = [], airServiceId = null) {
  const fromArsenal = airServiceId == null ? [] : weaponsForService(arsenal, airServiceId)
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
export function validateArsenal(arsenal, knownServiceIds = null, landServiceId = null) {
  const weapons = Array.isArray(arsenal?.weapons) ? arsenal.weapons : []
  const names = new Set()
  const known = Array.isArray(knownServiceIds) ? knownServiceIds.map(String) : null
  weapons.forEach((row) => {
    if (!row.name?.trim()) throw new Error('Weapon name is required.')
    const serviceId = positiveId(row.service)
    if (serviceId == null) throw new Error('Weapon service must be a Force service.')
    if (known && !known.includes(String(serviceId))) throw new Error('Weapon service must be a live Force service.')
    if (positiveId(row.categoryId) == null) throw new Error(`Weapon "${row.name}" requires a category.`)
    const land = landServiceId != null && String(row.service) === String(landServiceId)
    if (land) {
      if (row.props?.potential == null && row.props?.oli == null && row.props?.wei == null) {
        throw new Error(`Land weapon "${row.name}" requires OLI/WEI.`)
      }
      if (positiveId(row.armTypeId) == null) throw new Error(`Land weapon "${row.name}" requires an arm type.`)
    }
    const key = `${serviceId}:${String(row.name).trim().toLowerCase()}`
    if (names.has(key)) throw new Error(`Duplicate weapon name for this Force service: ${row.name}`)
    names.add(key)
  })
  const next = weapons.map((row) => {
    // eslint-disable-next-line no-unused-vars
    const { armType, ...rest } = row
    const serviceId = positiveId(row.service)
    const base = { ...rest, service: serviceId, categoryId: positiveId(row.categoryId) }
    if (landServiceId == null || String(serviceId) !== String(landServiceId)) return base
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
  ;(land?.nodeTypeResources || []).forEach((row) => {
    ;(row.weapons || []).forEach((w) => {
      if (same(w.weaponId, weaponId)) dependents.push(`Land unit resource for node type ${row.nodeTypeId}`)
    })
  })
  return dependents
}
