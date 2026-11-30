const storageKey = (userId) => `warplan.mapOpacity.v1.${userId || 'anon'}`

/** Saved per-filter / per-member opacities (survives refresh like filter visibility). */
export function loadMapOpacity(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const values = parsed.values && typeof parsed.values === 'object' ? parsed.values : parsed
    const out = {}
    for (const [id, value] of Object.entries(values)) {
      const next = Number(value)
      if (Number.isFinite(next)) out[id] = Math.min(1, Math.max(0.15, next))
    }
    return out
  } catch {
    return null
  }
}

export function saveMapOpacity(userId, opacityMap) {
  if (!userId || !opacityMap || typeof opacityMap !== 'object') return
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ values: opacityMap }))
  } catch {
    // quota / private mode — ignore
  }
}
