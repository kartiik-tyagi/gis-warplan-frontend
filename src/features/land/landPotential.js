/**
 * Force potential for land ORBAT nodes.
 * Own force potential = sum(weapon OLI/WEI × qty) + additional force potential.
 * A node with children = its own force potential + the force potential of its descendants.
 * Nodes whose type does not have land unit resources pass their descendants' totals upward.
 */

import { landUnitResourcesChecked } from '../admin/nodeTypeForm'
import { copyNodeResources, ownForcePotential, resourceForNodeType } from './landModel'

function same(a, b) {
  return String(a) === String(b)
}

function nonNeg(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return 0
  return number
}

function typeOf(node, nodeTypesById) {
  return nodeTypesById.get(node.nodeTypeId)
    || nodeTypesById.get(Number(node.nodeTypeId))
    || nodeTypesById.get(String(node.nodeTypeId))
    || null
}

function childrenOf(nodes, parentId) {
  return (nodes || []).filter((node) => same(node.parentId, parentId))
}

export function typeHasLandResources(type, forceServices) {
  return Boolean(type) && landUnitResourcesChecked(type, forceServices || [])
}

function roundPotential(value) {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Fill resources on nodes that have none, then sync force potential.
 * landBySide maps a side id to its land book and arsenal.
 */
export function fillMissingNodeResources(nodes, nodeTypesById, forceServices, landBySide, fallbackSideId) {
  if (!nodes?.length || !nodeTypesById) return nodes || []
  return nodes.map((node) => {
    const type = typeOf(node, nodeTypesById)
    if (!typeHasLandResources(type, forceServices)) return node
    if (node.landResources && typeof node.landResources === 'object') return node
    const side = String(node.homeSideId ?? fallbackSideId ?? '')
    const books = landBySide?.[side] || landBySide?.[String(fallbackSideId ?? '')] || null
    return {
      ...node,
      landResources: copyNodeResources(resourceForNodeType(books?.land, node.nodeTypeId)),
    }
  })
}

export function syncLandRollups(nodes, land, arsenal, nodeTypesById, options = {}) {
  if (!nodes?.length || !nodeTypesById) return nodes || []

  const forceServices = options.forceServices || []
  const landBySide = options.landBySide || null
  const byId = new Map(nodes.map((node) => [String(node.id), { ...node }]))
  const memo = new Map()

  function booksFor(node) {
    if (landBySide) {
      const side = String(node.homeSideId ?? '')
      if (landBySide[side]) return landBySide[side]
    }
    return { land, arsenal }
  }

  function resolve(id) {
    const key = String(id)
    if (memo.has(key)) return memo.get(key)
    const node = byId.get(key)
    if (!node) {
      const empty = { potential: 0, aVehicles: 0, bVehicles: 0, otherVehicles: 0, land: false }
      memo.set(key, empty)
      return empty
    }

    const type = typeOf(node, nodeTypesById)
    const hasResources = typeHasLandResources(type, forceServices)
    const children = childrenOf([...byId.values()], node.id)
    let childPotential = 0
    let aVehicles = 0
    let bVehicles = 0
    let otherVehicles = 0
    let descendantLand = false
    children.forEach((child) => {
      const childResult = resolve(child.id)
      childPotential += childResult.potential
      aVehicles += childResult.aVehicles
      bVehicles += childResult.bVehicles
      otherVehicles += childResult.otherVehicles
      if (childResult.land) descendantLand = true
    })

    if (!hasResources) {
      const result = {
        potential: childPotential,
        aVehicles,
        bVehicles,
        otherVehicles,
        land: descendantLand,
      }
      memo.set(key, result)
      return result
    }

    const books = booksFor(node)
    const resources = node.landResources && typeof node.landResources === 'object'
      ? node.landResources
      : resourceForNodeType(books?.land, node.nodeTypeId)
    const own = ownForcePotential(resources, books?.arsenal)
    const total = roundPotential(own + childPotential)
    node.potential = total
    node.forcePotential = total
    const resourceVehicles = resources || {}
    aVehicles += nonNeg(resourceVehicles.aVehicles)
    bVehicles += nonNeg(resourceVehicles.bVehicles)
    otherVehicles += nonNeg(resourceVehicles.otherVehicles)
    node.rollup_a_vehicles = aVehicles
    node.rollup_b_vehicles = bVehicles
    node.rollup_other_vehicles = otherVehicles
    const result = { potential: total, aVehicles, bVehicles, otherVehicles, land: true }
    memo.set(key, result)
    byId.set(key, node)
    return result
  }

  ;[...byId.keys()].forEach((id) => resolve(id))
  return nodes.map((node) => byId.get(String(node.id)) || node)
}
