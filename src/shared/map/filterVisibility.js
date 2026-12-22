const storageKey = (userId) => `warplan.mapFilters.v1.${userId || 'anon'}`

/** Snapshot of on/off + render mode for map filters (survives session refresh). */
export function loadFilterVisibility(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.items) ? parsed : null
  } catch {
    return null
  }
}

export function saveFilterVisibility(userId, filters) {
  if (!userId || !Array.isArray(filters)) return
  try {
    const payload = {
      items: filters.map((filter) => ({
        id: filter.id,
        visible: Boolean(filter.visible),
        renderMode: filter.renderMode === 'members' ? 'members' : 'group',
        members: (filter.members || []).map((member) => ({
          id: member.id,
          visible: Boolean(member.visible),
        })),
      })),
    }
    localStorage.setItem(storageKey(userId), JSON.stringify(payload))
  } catch {
    // quota / private mode — ignore
  }
}

/** Merge saved visibility onto freshly built catalog filters. */
export function applyFilterVisibility(filters, saved) {
  if (!saved?.items?.length || !Array.isArray(filters)) return filters
  const byId = new Map(saved.items.map((item) => [item.id, item]))
  return filters.map((filter) => {
    const snap = byId.get(filter.id)
    if (!snap) return filter
    if (filter.kind === 'group') {
      const memberVis = new Map((snap.members || []).map((member) => [member.id, member.visible]))
      const members = (filter.members || []).map((member) => ({
        ...member,
        visible: memberVis.has(member.id)
          ? Boolean(memberVis.get(member.id))
          : Boolean(member.visible),
      }))
      const onCount = members.filter((member) => member.visible).length
      return {
        ...filter,
        visible: Boolean(snap.visible) || onCount > 0,
        renderMode: snap.renderMode === 'members' || (onCount > 0 && onCount < members.length)
          ? 'members'
          : 'group',
        members,
      }
    }
    return { ...filter, visible: Boolean(snap.visible) }
  })
}
