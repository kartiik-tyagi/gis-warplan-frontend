/**
 * Pure helpers over the ORBAT document: { nodes: [{ id, parentId, nodeTypeId, homeSideId, name, ...extra }] }.
 * Every function returns new arrays; extra node fields are preserved as sent.
 */

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function nodesOf(orbatJson) {
  return Array.isArray(orbatJson?.nodes) ? orbatJson.nodes : []
}

export function indexNodes(nodes) {
  const byId = new Map()
  const children = new Map()
  nodes.forEach((node) => byId.set(node.id, node))
  nodes.forEach((node) => {
    const key = node.parentId && byId.has(node.parentId) ? node.parentId : ''
    if (!children.has(key)) children.set(key, [])
    children.get(key).push(node)
  })
  return { byId, children, roots: children.get('') || [] }
}

export function descendantIds(nodes, id) {
  const { children } = indexNodes(nodes)
  const found = new Set()
  const stack = [id]
  while (stack.length) {
    const current = stack.pop()
    ;(children.get(current) || []).forEach((child) => {
      if (!found.has(child.id)) {
        found.add(child.id)
        stack.push(child.id)
      }
    })
  }
  return found
}

export function pathTo(nodes, id) {
  const { byId } = indexNodes(nodes)
  const path = []
  let current = byId.get(id)
  const guard = new Set()
  while (current && !guard.has(current.id)) {
    guard.add(current.id)
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : null
  }
  return path
}

export function addChild(nodes, parentId, values) {
  const parent = nodes.find((node) => node.id === parentId)
  const node = {
    ...values,
    id: newId(),
    parentId,
    nodeTypeId: values.nodeTypeId ?? null,
    homeSideId: parent?.homeSideId ?? values.homeSideId,
    name: String(values.name || '').trim(),
  }
  return { nodes: [...nodes, node], node }
}

export function updateNode(nodes, id, patch) {
  return nodes.map((node) => (node.id === id ? { ...node, ...patch } : node))
}

export function removeSubtree(nodes, id) {
  const gone = descendantIds(nodes, id)
  gone.add(id)
  return nodes.filter((node) => !gone.has(node.id))
}

/** A node can move under any node that is neither itself nor one of its descendants; roots stay roots. */
export function canReparent(nodes, id, newParentId) {
  const node = nodes.find((item) => item.id === id)
  if (!node || !node.parentId) return false
  if (!newParentId || newParentId === id || newParentId === node.parentId) return false
  if (!nodes.some((item) => item.id === newParentId)) return false
  return !descendantIds(nodes, id).has(newParentId)
}

export function reparent(nodes, id, newParentId) {
  if (!canReparent(nodes, id, newParentId)) return nodes
  return updateNode(nodes, id, { parentId: newParentId })
}

/** Ids in the order the tree shows them, honouring which branches are open. */
export function visibleOrder(nodes, expanded) {
  const { children, roots } = indexNodes(nodes)
  const order = []
  const walk = (node, depth) => {
    order.push({ id: node.id, depth })
    if (expanded.has(node.id)) (children.get(node.id) || []).forEach((child) => walk(child, depth + 1))
  }
  roots.forEach((root) => walk(root, 0))
  return order
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    const next = {}
    Object.keys(value).sort().forEach((key) => {
      if (value[key] !== undefined) next[key] = canonical(value[key])
    })
    return next
  }
  return value
}

/** Compares node content regardless of object key order. */
export function sameNodes(a, b) {
  return JSON.stringify(canonical(a ?? [])) === JSON.stringify(canonical(b ?? []))
}

export function sameValue(a, b) {
  return JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null))
}

/**
 * Builds the partial changes between the saved nodes and the current nodes.
 * Each change carries the saved node so the server can detect a conflicting edit to the same node.
 */
export function diffNodes(saved, current) {
  const before = new Map((saved || []).map((node) => [String(node.id), node]))
  const after = new Map((current || []).map((node) => [String(node.id), node]))
  const changes = []
  const deleted = new Set()

  const removedRoot = (node) => {
    let parent = node.parentId
    const seen = new Set()
    while (parent != null && before.has(String(parent)) && !seen.has(String(parent))) {
      if (!after.has(String(parent))) return true
      seen.add(String(parent))
      parent = before.get(String(parent)).parentId
    }
    return false
  }

  before.forEach((node, id) => {
    if (after.has(id)) return
    deleted.add(id)
    if (removedRoot(node)) return
    const subtree = (saved || []).filter((item) => descendantIds(saved, node.id).has(item.id) || String(item.id) === id)
    changes.push({ op: 'delete', id: node.id, baseNode: node, baseNodes: subtree })
  })

  after.forEach((node, id) => {
    const previous = before.get(id)
    if (!previous) {
      changes.push({ op: 'upsert', node })
      return
    }
    if (sameValue(previous, node)) return
    const parentChanged = String(previous.parentId ?? '') !== String(node.parentId ?? '')
    const withoutParent = (item) => {
      const copy = { ...item }
      delete copy.parentId
      return copy
    }
    if (parentChanged && sameValue(withoutParent(previous), withoutParent(node))) {
      changes.push({ op: 'move', id: node.id, parentId: node.parentId, baseNode: previous })
      return
    }
    changes.push({ op: 'upsert', node, baseNode: previous })
  })
  return changes
}

/** Applies changed nodes and removed ids to a node list, keeping the order of existing nodes. */
export function mergeNodeChanges(nodes, changedNodes = [], removedIds = []) {
  const removed = new Set((removedIds || []).map(String))
  const incoming = new Map((changedNodes || []).map((node) => [String(node.id), node]))
  const next = []
  ;(nodes || []).forEach((node) => {
    const id = String(node.id)
    if (removed.has(id)) return
    if (incoming.has(id)) {
      next.push(incoming.get(id))
      incoming.delete(id)
    } else {
      next.push(node)
    }
  })
  incoming.forEach((node) => {
    if (!removed.has(String(node.id))) next.push(node)
  })
  return next
}
