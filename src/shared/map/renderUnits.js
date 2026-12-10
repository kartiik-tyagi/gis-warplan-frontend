/**
 * Turn catalog filters into the tile requests the map should make right now.
 * A layer outside its zoom range is omitted, so OpenLayers never asks for it.
 * A fully-on group is one request. If the current zoom hides some members,
 * that request names only the members that should show.
 */

function isGroupFilter(filter) {
  return filter?.kind === 'group' || String(filter?.id || '').startsWith('group:')
}

function finite(value) {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Visible when zoom >= min and zoom < max. Empty bounds mean no limit. */
export function zoomInRange(minZoom, maxZoom, zoom) {
  if (zoom == null || !Number.isFinite(Number(zoom))) return true
  const z = Number(zoom)
  const min = finite(minZoom)
  const max = finite(maxZoom)
  if (min != null && z < min) return false
  if (max != null && z >= max) return false
  return true
}

function stackKey(sortOrder, tie) {
  const primary = finite(sortOrder) ?? 100
  const secondary = finite(tie) ?? 0
  return primary * 100000 + secondary
}

function unitFrom(source, extras) {
  return {
    id: source.id,
    label: source.label,
    layers: extras.layers,
    base: Boolean(source.base),
    transparent: source.transparent !== false,
    visible: true,
    opacity: source.opacity ?? 1,
    sortOrder: extras.sortOrder,
    minZoom: null,
    maxZoom: null,
  }
}

function memberOn(filter, member, mixed) {
  if (filter.renderMode === 'members' || mixed) return Boolean(member.visible)
  return Boolean(filter.visible)
}

export function renderUnitsFromFilters(filters, zoom) {
  const units = []
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      const members = filter.members || []
      const mixed = members.length
        && members.some((member) => member.visible)
        && members.some((member) => !member.visible)
      const useMembers = filter.renderMode === 'members'
        || mixed
        || (filter.visible && !String(filter.layers || '').trim() && members.length)
      if (useMembers) {
        for (const member of members) {
          if (!memberOn(filter, member, mixed) || !member.layers) continue
          if (!zoomInRange(member.minZoom, member.maxZoom, zoom)) continue
          units.push(unitFrom(member, {
            layers: member.layers,
            sortOrder: stackKey(filter.sortOrder, member.sortOrder),
          }))
        }
        continue
      }
      if (!filter.visible) continue
      const named = members.filter((member) => member.layers)
      const inRange = named.filter((member) => zoomInRange(member.minZoom, member.maxZoom, zoom))
      if (!inRange.length) continue
      const allInRange = inRange.length === named.length
      const groupName = String(filter.layers || '').trim()
      const joined = named.map((member) => member.layers).join(',')
      const geoGroup = Boolean(filter.geoGroup) && groupName && groupName !== joined
      const layers = allInRange && (geoGroup || groupName)
        ? (geoGroup ? groupName : joined)
        : inRange.map((member) => member.layers).join(',')
      if (!layers) continue
      units.push(unitFrom(filter, {
        layers,
        sortOrder: stackKey(filter.sortOrder, 0),
      }))
      continue
    }
    if (!filter.visible || !filter.layers) continue
    if (!zoomInRange(filter.minZoom, filter.maxZoom, zoom)) continue
    units.push(unitFrom(filter, {
      layers: filter.layers,
      sortOrder: stackKey(filter.sortOrder, 0),
    }))
  }
  return coalesceUnits(units)
}

/**
 * Layers that share opacity and transparency become one WMS image.
 * The browser then decodes one tile grid instead of one per layer, so turning
 * several layers on does not freeze the screen. A layer with its own opacity
 * stays its own image.
 */
function coalesceUnits(units) {
  const sorted = [...units].sort((left, right) => {
    if (Boolean(left.base) !== Boolean(right.base)) return left.base ? -1 : 1
    return (left.sortOrder ?? 0) - (right.sortOrder ?? 0)
  })
  const merged = []
  for (const unit of sorted) {
    const previous = merged[merged.length - 1]
    const layers = previous ? `${previous.layers},${unit.layers}` : ''
    const sameLook = previous
      && Boolean(previous.base) === Boolean(unit.base)
      && Boolean(previous.transparent) === Boolean(unit.transparent)
      && Math.abs((previous.opacity ?? 1) - (unit.opacity ?? 1)) < 0.001
      && layers.length < 1500
    if (sameLook) {
      previous.layers = layers
      previous.id = `${previous.id}|${unit.id}`
      continue
    }
    merged.push({ ...unit })
  }
  return merged
}

function extentOf(item) {
  const west = finite(item?.west)
  const south = finite(item?.south)
  const east = finite(item?.east)
  const north = finite(item?.north)
  if (west == null || south == null || east == null || north == null) return null
  if (east <= west || north <= south) return null
  return { west, south, east, north }
}

function footprintWanted(item, zoom) {
  if (!item?.visible || !item.footprintEnabled) return false
  if (!extentOf(item)) return false
  if (zoomInRange(item.minZoom, item.maxZoom, zoom)) return false
  const bandMax = item.footprintMaxZoom != null && item.footprintMaxZoom !== ''
    ? item.footprintMaxZoom
    : item.minZoom
  return zoomInRange(item.footprintMinZoom, bandMax, zoom)
}

function markFrom(item) {
  const extent = extentOf(item)
  return {
    id: item.id,
    label: item.label,
    icon: item.footprintIcon || '',
    ...extent,
  }
}

/** Marks for layers that are switched on but not loading tiles at this zoom. */
export function footprintMarks(filters, zoom) {
  const marks = []
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      const members = filter.members || []
      const mixed = members.length
        && members.some((member) => member.visible)
        && members.some((member) => !member.visible)
      for (const member of members) {
        if (!memberOn(filter, member, mixed)) continue
        if (footprintWanted(member, zoom)) marks.push(markFrom(member))
      }
      continue
    }
    if (footprintWanted(filter, zoom)) marks.push(markFrom(filter))
  }
  return marks
}
