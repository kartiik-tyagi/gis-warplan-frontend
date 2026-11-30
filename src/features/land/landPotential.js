/**
 * Force potential + capability rollups for land ORBAT nodes.
 * unitPotential = armBase + sum(weapon.potential × qty) + resourcePotential + potential_extra
 * parentPotential = sum(children) + potential_extra
 */

import { resourceForUnitType } from './landModel'
import { weaponById } from '../arsenal/arsenalModel'

export const LAND_FORMATION_CODES = Object.freeze([
  'THEATRE',
  'CORPS',
  'DIVISION',
  'BRIGADE',
  'BATTALION',
])

export const LAND_UNIT_CODE = 'LAND_UNIT'

function same(a, b) {
  return String(a) === String(b)
}

function nonNeg(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return 0
  return number
}

function typeCodeOf(node, nodeTypesById) {
  const type = nodeTypesById.get(node.nodeTypeId) || nodeTypesById.get(Number(node.nodeTypeId))
  return type?.code || null
}

function extraOf(node) {
  return nonNeg(node.potential_extra)
}

/**
 * Breakdown for a LAND_UNIT leaf.
 */
export function computeUnitPotentialBreakdown(node, land, arsenal) {
  const warnings = []
  const arm = node?.arm || ''
  const unitType = node?.land_unit_type || ''
  const armCode = arm ? String(arm).toUpperCase() : ''
  const armRow = armCode
    ? (land?.armBases || []).find((item) => String(item.armType).toUpperCase() === armCode)
    : null
  const armPart = armRow ? nonNeg(armRow.basePotential) : 0
  if (arm && !armRow) warnings.push(`No arm base for ${arm}`)

  const resource = resourceForUnitType(land, unitType)
  if (unitType && !resource) warnings.push(`No unit resource template for ${unitType}`)

  const resourcePart = resource ? nonNeg(resource.resourcePotential) : 0
  let weaponsPart = 0
  ;(resource?.weapons || []).forEach((row) => {
    const weapon = weaponById(arsenal, row.weaponId)
    if (!weapon) {
      warnings.push(`Missing weapon ${row.weaponId}`)
      return
    }
    const weaponPotential = weapon.props?.potential ?? weapon.props?.oli ?? weapon.props?.wei
    weaponsPart += nonNeg(weaponPotential) * nonNeg(row.quantity)
  })

  const extra = extraOf(node)
  const computed = armPart + weaponsPart + resourcePart
  return {
    arm: armPart,
    weapons: weaponsPart,
    resources: resourcePart,
    extra,
    computed,
    total: computed + extra,
    warnings,
    aVehicles: resource ? nonNeg(resource.aVehicles) : 0,
    bVehicles: resource ? nonNeg(resource.bVehicles) : 0,
  }
}

function childrenOf(nodes, parentId) {
  return (nodes || []).filter((node) => same(node.parentId, parentId))
}

/**
 * Bottom-up sync of potential and capability rollups for land nodes.
 * Safe empty defaults when land/arsenal missing.
 */
export function syncLandRollups(nodes, land, arsenal, nodeTypesById) {
  if (!nodes?.length || !nodeTypesById) return nodes || []

  const byId = new Map(nodes.map((node) => [String(node.id), { ...node }]))
  const memo = new Map()

  function resolve(id) {
    const key = String(id)
    if (memo.has(key)) return memo.get(key)
    const node = byId.get(key)
    if (!node) {
      const empty = { potential: 0, aVehicles: 0, bVehicles: 0 }
      memo.set(key, empty)
      return empty
    }

    const code = typeCodeOf(node, nodeTypesById)
    if (code === LAND_UNIT_CODE) {
      const breakdown = computeUnitPotentialBreakdown(node, land, arsenal)
      node.potential = breakdown.total
      const result = {
        potential: breakdown.total,
        aVehicles: breakdown.aVehicles,
        bVehicles: breakdown.bVehicles,
      }
      memo.set(key, result)
      byId.set(key, node)
      return result
    }

    if (!LAND_FORMATION_CODES.includes(code)) {
      const result = { potential: nonNeg(node.potential), aVehicles: 0, bVehicles: 0 }
      memo.set(key, result)
      return result
    }

    let childPotential = 0
    let aVehicles = 0
    let bVehicles = 0
    childrenOf([...byId.values()], node.id).forEach((child) => {
      const childResult = resolve(child.id)
      childPotential += childResult.potential
      aVehicles += childResult.aVehicles
      bVehicles += childResult.bVehicles
    })

    const total = childPotential + extraOf(node)
    node.potential = total
    node.rollup_a_vehicles = aVehicles
    node.rollup_b_vehicles = bVehicles
    const result = { potential: total, aVehicles, bVehicles }
    memo.set(key, result)
    byId.set(key, node)
    return result
  }

  ;[...byId.keys()].forEach((id) => resolve(id))
  return nodes.map((node) => byId.get(String(node.id)) || node)
}
