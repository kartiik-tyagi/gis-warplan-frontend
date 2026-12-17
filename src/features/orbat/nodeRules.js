import { servicesOverlap, sideAllowed, sidesOf, servicesOf } from '../admin/nodeTypeForm'

export function typeCode(type) {
  return type?.code || ''
}

export function fieldsOf(type) {
  return Array.isArray(type?.properties?.fields) ? type.properties.fields : []
}

export function isRootType(type) {
  return Boolean(type?.properties?.root)
}

export function levelIdOf(type) {
  const raw = type?.properties?.level
  const id = Number(raw)
  return Number.isFinite(id) && id > 0 ? id : null
}

function typeById(typesById, id) {
  if (id == null || id === '') return null
  if (typesById instanceof Map) {
    return typesById.get(id) || typesById.get(Number(id)) || typesById.get(String(id)) || null
  }
  return (typesById || []).find((type) => String(type.id) === String(id)) || null
}

function levelById(levels, id) {
  if (id == null) return null
  return (levels || []).find((row) => String(row.id) === String(id)) || null
}

function nodesById(nodes) {
  const map = new Map()
  ;(nodes || []).forEach((node) => {
    if (node?.id) map.set(String(node.id), node)
  })
  return map
}

/** Root is depth 0. Each child is parent depth + 1. */
export function depthOf(node, nodes) {
  const byId = nodes instanceof Map ? nodes : nodesById(nodes)
  let depth = 0
  let current = node
  const seen = new Set()
  while (current?.parentId) {
    if (seen.has(String(current.id))) break
    seen.add(String(current.id))
    const parent = byId.get(String(current.parentId))
    if (!parent) break
    depth += 1
    current = parent
  }
  return depth
}

export function depthAllowed(depth, root, level) {
  if (depth === 0) return Boolean(root)
  if (!level || level.minLevel == null) return false
  if (depth > Number(level.minLevel)) return false
  if (level.maxLevel == null || level.maxLevel === '') return depth >= 1
  return depth >= Number(level.maxLevel)
}

export function allowedDepths(root, level) {
  const parts = []
  if (root) parts.push('0')
  if (level && level.minLevel != null) {
    const floor = level.maxLevel == null || level.maxLevel === '' ? 1 : Number(level.maxLevel)
    const ceiling = Number(level.minLevel)
    if (floor <= ceiling) parts.push(floor === ceiling ? String(floor) : `${floor}–${ceiling}`)
  }
  return parts.length ? parts.join(', ') : 'none'
}

/**
 * Placement: depth band from the type's unit level, home side, and Force service overlap with the parent type.
 * `parent` is the parent node (null for a root). `nodes` is the current tree.
 */
export function placementReason(type, parent, nodes, homeSideId, levels, types) {
  if (!type) return 'Choose a node type.'
  const side = homeSideId != null && homeSideId !== '' ? homeSideId : parent?.homeSideId
  if (side != null && side !== '' && !sideAllowed(type, side)) {
    return `${type.name} is not allowed for this side.`
  }
  const depth = parent ? depthOf(parent, nodes) + 1 : 0
  const root = isRootType(type)
  if (depth === 0 && !root) {
    return `${type.name} can sit at the root only when it is a Root Type.`
  }
  const level = levelById(levels, levelIdOf(type))
  if (!levelIdOf(type) || !level) {
    return `${type.name} needs a Unit Level Type.`
  }
  if (!depthAllowed(depth, root, level)) {
    return `${type.name} can sit only at depth ${allowedDepths(root, level)}.`
  }
  if (parent) {
    const parentType = typeById(types, parent.nodeTypeId)
    if (parentType && !servicesOverlap(type, parentType)) {
      return `${type.name} cannot sit under ${parentType.name} for this Force service.`
    }
  }
  return ''
}

export function canSitUnder(type, parent, nodes, homeSideId = null, levels = [], types = []) {
  return !placementReason(type, parent, nodes, homeSideId, levels, types)
}

export function allowedChildren(types, parent, nodes, homeSideId = null, levels = []) {
  return (types || []).filter((type) => canSitUnder(type, parent, nodes, homeSideId, levels, types))
}

export function childAllowed(typesById, node, parent, homeSideId = null, nodes = [], levels = []) {
  const type = typeById(typesById, node?.nodeTypeId)
  const side = homeSideId != null && homeSideId !== '' ? homeSideId : node?.homeSideId
  const types = typesById instanceof Map ? [...typesById.values()] : typesById
  return canSitUnder(type, parent, nodes, side, levels, types)
}

function typeOfNode(types, node) {
  return (types || []).find((type) => String(type.id) === String(node?.nodeTypeId)) || null
}

export function parentsForType(type, nodes, types, homeSideId = null, levels = []) {
  if (!type) return []
  return (nodes || []).filter((node) => {
    const side = homeSideId != null && homeSideId !== '' ? homeSideId : node?.homeSideId
    return canSitUnder(type, node, nodes, side, levels, types)
  })
}

export function placeableTypes(types, nodes, homeSideId = null, levels = []) {
  return (types || []).filter((type) => {
    if (homeSideId != null && homeSideId !== '' && !sideAllowed(type, homeSideId)) return false
    return parentsForType(type, nodes, types, homeSideId, levels).length > 0
  })
}

/** After a move, every node in the dragged subtree must still fit its type's band. */
export function subtreePlacementError(nodes, movingId, newParentId, types, levels, homeSideId = null) {
  const next = (nodes || []).map((node) => (
    String(node.id) === String(movingId) ? { ...node, parentId: newParentId } : node
  ))
  const byId = nodesById(next)
  const start = byId.get(String(movingId))
  if (!start) return 'That node is not in this tree.'
  const stack = [start]
  const seen = new Set()
  while (stack.length) {
    const node = stack.pop()
    if (!node || seen.has(String(node.id))) continue
    seen.add(String(node.id))
    const parent = node.parentId ? byId.get(String(node.parentId)) : null
    const type = typeOfNode(types, node)
    const reason = placementReason(type, parent, next, node.homeSideId ?? homeSideId, levels, types)
    if (reason) return `${node.name}: ${reason}`
    next.filter((child) => String(child.parentId) === String(node.id)).forEach((child) => stack.push(child))
  }
  return ''
}

export { sideAllowed, servicesOverlap, sidesOf, servicesOf }
