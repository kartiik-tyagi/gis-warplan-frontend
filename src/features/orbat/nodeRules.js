import { servicesOverlap, sideAllowed, sidesOf, servicesOf } from '../admin/nodeTypeForm'

export function typeCode(type) {
  return type?.code || ''
}

export function fieldsOf(type) {
  return Array.isArray(type?.properties?.fields) ? type.properties.fields : []
}

/** A missing or empty parent list means any parent. */
export function parentsOf(type) {
  const parents = type?.properties?.parents
  if (!Array.isArray(parents) || !parents.length) return null
  return parents
}

export function isRootType(type) {
  return Boolean(type?.properties?.root)
}

function typeById(typesById, id) {
  if (id == null || id === '') return null
  return typesById.get(id) || typesById.get(Number(id)) || typesById.get(String(id)) || null
}

/**
 * A root with no parent list can only sit at the top. A root that names parents may also sit under those
 * types. Any other type with no parent list may sit anywhere.
 * Side and service scopes must also allow the placement (empty = all).
 */
export function canSitUnder(type, parentType, homeSideId = null) {
  if (!type) return false
  if (homeSideId != null && homeSideId !== '' && !sideAllowed(type, homeSideId)) return false
  if (parentType && !servicesOverlap(type, parentType)) return false
  const parents = parentsOf(type)
  const parentCode = typeCode(parentType)
  if (isRootType(type) && !parents) return false
  if (!parents) return true
  return parents.includes(parentCode)
}

/** Types that may be added under this parent for the given home side. */
export function allowedChildren(types, parentType, homeSideId = null) {
  return (types || []).filter((type) => canSitUnder(type, parentType, homeSideId))
}

export function childAllowed(typesById, node, parent, homeSideId = null) {
  const type = typeById(typesById, node?.nodeTypeId)
  const parentType = typeById(typesById, parent?.nodeTypeId)
  const side = homeSideId != null && homeSideId !== '' ? homeSideId : node?.homeSideId
  return canSitUnder(type, parentType, side)
}

function typeOfNode(types, node) {
  return types.find((type) => String(type.id) === String(node?.nodeTypeId)) || null
}

/** Nodes already in the tree that this type is allowed to sit under. */
export function parentsForType(type, nodes, types, homeSideId = null) {
  if (!type) return []
  return (nodes || []).filter((node) => {
    const parentType = typeOfNode(types, node)
    const side = homeSideId != null && homeSideId !== '' ? homeSideId : node?.homeSideId
    return canSitUnder(type, parentType, side)
  })
}

/** Types that have at least one legal parent in the current tree for this side. */
export function placeableTypes(types, nodes, homeSideId = null) {
  return (types || []).filter((type) => {
    if (homeSideId != null && homeSideId !== '' && !sideAllowed(type, homeSideId)) return false
    return parentsForType(type, nodes, types, homeSideId).length > 0
  })
}

export { sideAllowed, servicesOverlap, sidesOf, servicesOf }
