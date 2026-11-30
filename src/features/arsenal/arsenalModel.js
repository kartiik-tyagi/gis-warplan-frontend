/**
 * Shared service arsenal — Phase 0 on standard ORBAT metadata.std.arsenal.
 * See docs/LAND-STANDARD-DATA-SCHEMA.docx. Services: AIR | LAND | NAVAL.
 */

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
  return {
    categories: Array.isArray(raw.categories) ? raw.categories : [],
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

export function categoriesForService(arsenal, service) {
  return (arsenal?.categories || []).filter((row) => same(row.service, service))
}

export function weaponById(arsenal, id) {
  return (arsenal?.weapons || []).find((row) => same(row.id, id)) || null
}

export function categoryById(arsenal, id) {
  return (arsenal?.categories || []).find((row) => same(row.id, id)) || null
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
 * Promote legacy metadata.std.air.weapons into arsenal when arsenal is empty.
 * Keeps weapon ids stable so air configs keep working.
 */
export function promoteAirWeaponsToArsenal(metadata) {
  const arsenal = arsenalFromMetadata(metadata)
  const airWeapons = Array.isArray(metadata?.std?.air?.weapons) ? metadata.std.air.weapons : []
  if (arsenal.weapons.length || !airWeapons.length) {
    return { arsenal, migrated: false }
  }

  const categories = []
  const typeToCategory = new Map()
  airWeapons.forEach((wpn) => {
    const typeCode = String(wpn.type || 'OTHER').toUpperCase()
    if (!typeToCategory.has(typeCode)) {
      const cat = {
        id: uid('cat'),
        service: 'AIR',
        armType: null,
        name: wpn.type || typeCode,
      }
      typeToCategory.set(typeCode, cat)
      categories.push(cat)
    }
  })

  const weapons = airWeapons.map((wpn) => {
    const typeCode = String(wpn.type || 'OTHER').toUpperCase()
    const cat = typeToCategory.get(typeCode)
    return {
      id: wpn.id,
      service: 'AIR',
      categoryId: cat?.id || null,
      armType: null,
      name: wpn.name || 'Weapon',
      props: {
        weight: wpn.weight ?? null,
        sskp: wpn.sskp ?? null,
        cep: wpn.cep ?? null,
        rep: wpn.rep ?? null,
        dep: wpn.dep ?? null,
        legacyType: wpn.type || null,
      },
    }
  })

  return {
    arsenal: { categories, weapons },
    migrated: true,
  }
}

/** Resolve weapons list for Air UI: arsenal AIR weapons, else legacy air.weapons. */
export function airWeaponsFromBooks(air, arsenal) {
  const fromArsenal = weaponsForService(arsenal, 'AIR')
  if (fromArsenal.length) {
    return fromArsenal.map((row) => ({
      id: row.id,
      name: row.name,
      type: categoryById(arsenal, row.categoryId)?.name || row.props?.legacyType || '',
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

export function validateArsenal(arsenal) {
  const next = {
    categories: Array.isArray(arsenal?.categories) ? arsenal.categories : [],
    weapons: Array.isArray(arsenal?.weapons) ? arsenal.weapons : [],
  }
  const catIds = new Set(next.categories.map((row) => String(row.id)))
  const catNames = new Set()
  next.categories.forEach((row) => {
    if (!row.name?.trim()) throw new Error('Weapon category name is required.')
    if (!['AIR', 'LAND', 'NAVAL'].includes(String(row.service))) {
      throw new Error('Weapon category service must be AIR, LAND, or NAVAL.')
    }
    if (row.service === 'LAND' && !row.armType) {
      throw new Error(`Land category "${row.name}" requires an arm type.`)
    }
    const nameKey = `${row.service}:${String(row.name).trim().toLowerCase()}`
    if (catNames.has(nameKey)) throw new Error(`Duplicate category name for ${row.service}: ${row.name}`)
    catNames.add(nameKey)
  })
  const names = new Set()
  next.weapons.forEach((row) => {
    if (!row.name?.trim()) throw new Error('Weapon name is required.')
    if (!['AIR', 'LAND', 'NAVAL'].includes(String(row.service))) {
      throw new Error('Weapon service must be AIR, LAND, or NAVAL.')
    }
    if (!row.categoryId) throw new Error(`Weapon "${row.name}" requires a category.`)
    if (!catIds.has(String(row.categoryId))) {
      throw new Error(`Weapon "${row.name}" references a missing category.`)
    }
    const cat = next.categories.find((item) => same(item.id, row.categoryId))
    if (cat && String(cat.service) !== String(row.service)) {
      throw new Error(`Weapon "${row.name}" category must belong to the same service.`)
    }
    if (row.service === 'LAND') {
      if (row.props?.potential == null && row.props?.oli == null && row.props?.wei == null) {
        throw new Error(`Land weapon "${row.name}" requires potential (OLI/WEI).`)
      }
      if (!row.armType) throw new Error(`Land weapon "${row.name}" requires an arm type.`)
    }
    const key = `${row.service}:${String(row.name).trim().toLowerCase()}`
    if (names.has(key)) throw new Error(`Duplicate weapon name for ${row.service}: ${row.name}`)
    names.add(key)
  })
  next.weapons = next.weapons.map((row) => {
    if (String(row.service) !== 'LAND') return row
    const potential = asNonNeg(row.props?.potential ?? row.props?.oli ?? row.props?.wei, 'Weapon potential')
    return { ...row, props: { potential } }
  })
  return next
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
