/**
 * Force potential + capability rollups for land ORBAT nodes.
 * unitPotential = sum(weapon.potential × qty) + resourcePotential + potential_extra
 * parentPotential = sum(children) + potential_extra
 */

export const LAND_PLATFORM_CODES = Object.freeze([
  'THEATRE',
  'CORPS',
  'DIVISION',
  'BRIGADE',
  'BATTALION',
])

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
      const empty = { potential: 0, aVehicles: 0, bVehicles: 0, otherVehicles: 0 }
      memo.set(key, empty)
      return empty
    }

    const code = typeCodeOf(node, nodeTypesById)
    if (!LAND_PLATFORM_CODES.includes(code)) {
      const result = { potential: nonNeg(node.potential), aVehicles: 0, bVehicles: 0, otherVehicles: 0 }
      memo.set(key, result)
      return result
    }

    let childPotential = 0
    let aVehicles = 0
    let bVehicles = 0
    let otherVehicles = 0
    childrenOf([...byId.values()], node.id).forEach((child) => {
      const childResult = resolve(child.id)
      childPotential += childResult.potential
      aVehicles += childResult.aVehicles
      bVehicles += childResult.bVehicles
      otherVehicles += childResult.otherVehicles
    })

    const total = childPotential + extraOf(node)
    node.potential = total
    node.rollup_a_vehicles = aVehicles
    node.rollup_b_vehicles = bVehicles
    node.rollup_other_vehicles = otherVehicles
    const result = { potential: total, aVehicles, bVehicles, otherVehicles }
    memo.set(key, result)
    byId.set(key, node)
    return result
  }

  ;[...byId.keys()].forEach((id) => resolve(id))
  return nodes.map((node) => byId.get(String(node.id)) || node)
}
