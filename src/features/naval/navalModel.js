/**
 * Naval Standard Data — Phase 0 on standard ORBAT metadata.std.naval.
 *
 * ORBAT (plotted): NAVAL_PORT (site), NAVAL_SURFACE, NAVAL_SUBMARINE.
 * Catalogues: aircraft, helicopters, surfaceClasses, submarineClasses,
 * subSurfaceSystems, mines (+ holdings for pool items).
 * Combat catalogues may carry NAVAL arsenal weapons+qty (like land resources).
 */

import { weaponById } from '../arsenal/arsenalModel'

export const NAVAL_PORT_CODE = 'NAVAL_PORT'
export const NAVAL_SURFACE_CODE = 'NAVAL_SURFACE'
export const NAVAL_SUBMARINE_CODE = 'NAVAL_SUBMARINE'

/** Catalogues that support a weapons loadout contributing to potential. */
export const NAVAL_ARMED_KEYS = Object.freeze([
  'aircraft',
  'helicopters',
  'surfaceClasses',
  'submarineClasses',
])

export function emptyNavalBook() {
  return {
    aircraft: [],
    helicopters: [],
    surfaceClasses: [],
    submarineClasses: [],
    subSurfaceSystems: [],
    mines: [],
    holdings: {
      aircraft: [],
      helicopters: [],
      subSurfaceSystems: [],
      mines: [],
    },
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function normalizeRow(row) {
  if (!row || typeof row !== 'object') return row
  return {
    ...row,
    weapons: asArray(row.weapons).map((w) => ({
      weaponId: w.weaponId,
      quantity: Number(w.quantity) || 0,
    })),
  }
}

export function navalFromMetadata(metadata) {
  const raw = metadata?.std?.naval
  if (!raw || typeof raw !== 'object') return emptyNavalBook()
  return {
    ...emptyNavalBook(),
    aircraft: asArray(raw.aircraft).map(normalizeRow),
    helicopters: asArray(raw.helicopters).map(normalizeRow),
    surfaceClasses: asArray(raw.surfaceClasses).map(normalizeRow),
    submarineClasses: asArray(raw.submarineClasses).map(normalizeRow),
    subSurfaceSystems: asArray(raw.subSurfaceSystems).map(normalizeRow),
    mines: asArray(raw.mines).map(normalizeRow),
    holdings: {
      aircraft: asArray(raw.holdings?.aircraft),
      helicopters: asArray(raw.holdings?.helicopters),
      subSurfaceSystems: asArray(raw.holdings?.subSurfaceSystems),
      mines: asArray(raw.holdings?.mines),
    },
  }
}

export function metadataWithNaval(metadata, naval) {
  const base = metadata && typeof metadata === 'object' ? { ...metadata } : {}
  const std = base.std && typeof base.std === 'object' ? { ...base.std } : {}
  std.naval = naval
  base.std = std
  return base
}

export function uid(prefix = 'nav') {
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

function asQty(value, label = 'Quantity') {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${label} must be a whole number, zero or more.`)
  }
  return number
}

function asPositiveInt(value, label) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${label} must be a whole number, one or more.`)
  }
  return number
}

export function holdingQty(holdings, typeId) {
  const row = (holdings || []).find((item) => same(item.typeId, typeId))
  return row ? Number(row.quantity || 0) : 0
}

export function setHolding(list, typeId, quantity) {
  const qty = asQty(quantity)
  const next = (list || []).filter((row) => !same(row.typeId, typeId))
  if (qty === 0) return next
  next.push({ id: uid('hold'), typeId, quantity: qty })
  return next
}

/** One row per weapon id; duplicates are rejected. */
export function assertUniqueNavalWeapons(weapons) {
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

function assertUniqueNames(rows, label, withWeapons) {
  const seen = new Set()
  ;(rows || []).forEach((row) => {
    if (!row.name?.trim()) throw new Error(`${label} name is required.`)
    const key = String(row.name).trim().toLowerCase()
    if (seen.has(key)) throw new Error(`Duplicate ${label} name: ${row.name}`)
    seen.add(key)
    asNonNeg(row.potential, `${label} potential`)
    if (withWeapons) assertUniqueNavalWeapons((row.weapons || []).filter((w) => w.weaponId))
  })
}

export function validateNavalBook(naval) {
  const next = {
    ...emptyNavalBook(),
    ...naval,
    holdings: {
      ...emptyNavalBook().holdings,
      ...(naval?.holdings || {}),
    },
  }

  assertUniqueNames(next.aircraft, 'Naval aircraft', true)
  assertUniqueNames(next.helicopters, 'Naval helicopter', true)
  assertUniqueNames(next.surfaceClasses, 'Surface vessel class', true)
  assertUniqueNames(next.submarineClasses, 'Submarine class', true)
  assertUniqueNames(next.subSurfaceSystems, 'Sub-surface system', false)
  assertUniqueNames(next.mines, 'Naval mine', false)

  const pools = [
    ['aircraft', next.aircraft, next.holdings.aircraft],
    ['helicopters', next.helicopters, next.holdings.helicopters],
    ['subSurfaceSystems', next.subSurfaceSystems, next.holdings.subSurfaceSystems],
    ['mines', next.mines, next.holdings.mines],
  ]
  pools.forEach(([label, catalogue, holdings]) => {
    const ids = new Set((catalogue || []).map((row) => String(row.id)))
    ;(holdings || []).forEach((row) => {
      if (!ids.has(String(row.typeId))) throw new Error(`Holding references unknown ${label}.`)
      asQty(row.quantity, `${label} holding`)
    })
  })

  return next
}

export function classById(list, id) {
  return (list || []).find((row) => same(row.id, id)) || null
}

function softNonNeg(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return 0
  return number
}

export function weaponPotentialOf(weapon) {
  return softNonNeg(weapon?.props?.potential ?? weapon?.props?.oli ?? weapon?.props?.wei)
}

/** Base potential + Σ(weapon.potential × qty) for a catalogue row. */
export function cataloguePotentialOf(row, arsenal) {
  let total = softNonNeg(row?.potential)
  ;(row?.weapons || []).forEach((item) => {
    const weapon = weaponById(arsenal, item.weaponId)
    if (!weapon) return
    total += weaponPotentialOf(weapon) * softNonNeg(item.quantity)
  })
  return total
}

/** Live weapons contribution for editors. */
export function navalWeaponsPotential(weapons, arsenal) {
  let total = 0
  ;(weapons || []).forEach((row) => {
    const weapon = weaponById(arsenal, row.weaponId)
    if (!weapon) return
    total += weaponPotentialOf(weapon) * softNonNeg(row.quantity)
  })
  return total
}

export function surfacePotentialOf(node, naval, arsenal) {
  const cls = classById(naval?.surfaceClasses, node?.vessel_class)
  return cataloguePotentialOf(cls, arsenal) + softNonNeg(node?.potential_extra)
}

export function submarinePotentialOf(node, naval, arsenal) {
  const cls = classById(naval?.submarineClasses, node?.submarine_class)
  return cataloguePotentialOf(cls, arsenal) + softNonNeg(node?.potential_extra)
}

function typeCodeOf(node, nodeTypesById) {
  const type = nodeTypesById.get(node.nodeTypeId) || nodeTypesById.get(Number(node.nodeTypeId))
  return type?.code || null
}

function childrenOf(nodes, parentId) {
  return (nodes || []).filter((node) => same(node.parentId, parentId))
}

/**
 * Sync naval leaf potentials and roll NAVAL_PORT = sum(children) + vessel_potential.
 * Composes with land sync; only mutates naval-typed nodes.
 */
export function syncNavalRollups(nodes, naval, arsenal, nodeTypesById) {
  if (!nodes?.length || !nodeTypesById) return nodes || []

  const byId = new Map(nodes.map((node) => [String(node.id), { ...node }]))
  const memo = new Map()

  function resolve(id) {
    const key = String(id)
    if (memo.has(key)) return memo.get(key)
    const node = byId.get(key)
    if (!node) {
      const empty = { potential: 0 }
      memo.set(key, empty)
      return empty
    }

    const code = typeCodeOf(node, nodeTypesById)
    if (code === NAVAL_SURFACE_CODE) {
      const total = surfacePotentialOf(node, naval, arsenal)
      node.potential = total
      const result = { potential: total }
      memo.set(key, result)
      byId.set(key, node)
      return result
    }
    if (code === NAVAL_SUBMARINE_CODE) {
      const total = submarinePotentialOf(node, naval, arsenal)
      node.potential = total
      const result = { potential: total }
      memo.set(key, result)
      byId.set(key, node)
      return result
    }
    if (code === NAVAL_PORT_CODE) {
      let childPotential = 0
      childrenOf([...byId.values()], node.id).forEach((child) => {
        childPotential += resolve(child.id).potential
      })
      const total = childPotential + softNonNeg(node.vessel_potential)
      node.potential = total
      const result = { potential: total }
      memo.set(key, result)
      byId.set(key, node)
      return result
    }

    const result = { potential: softNonNeg(node.potential) }
    memo.set(key, result)
    return result
  }

  ;[...byId.keys()].forEach((id) => resolve(id))
  return nodes.map((node) => byId.get(String(node.id)) || node)
}
