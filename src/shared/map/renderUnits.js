/**
 * Turn catalog filters into the tile requests the map should make right now.
 * Each catalog layer is its own request. Turning one layer on or off, or
 * crossing its zoom range, does not rebuild the others.
 * A layer outside its zoom range is omitted, so OpenLayers never asks for it.
 *
 * Filters arrive top-first (see drawOrder.js). Every catalog layer gets a fixed
 * stacking slot from that order, whether or not it is drawn right now, so showing
 * or hiding one layer never moves another. Slots are negative so tiles stay under
 * footprints, units and drawings.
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

/** Top-first catalog layers with their base flag; a base group makes all its layers base. */
function stackingOrder(filters) {
  const seen = new Set()
  const over = []
  const under = []
  const add = (id, base) => {
    if (!id || seen.has(id)) return
    seen.add(id)
    ;(base ? under : over).push(id)
  }
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      for (const member of filter.members || []) add(member.id, Boolean(member.base || filter.base))
      continue
    }
    add(filter.id, Boolean(filter.base))
  }
  const slots = new Map()
  ;[...over, ...under].forEach((id, index) => slots.set(id, -1 - index))
  return slots
}

function unitFrom(source, extras) {
  return {
    id: source.id,
    label: source.label,
    layers: extras.layers,
    base: Boolean(extras.base),
    transparent: source.transparent !== false,
    visible: true,
    opacity: source.opacity ?? 1,
    zIndex: extras.zIndex,
  }
}

function memberOn(filter, member, mixed) {
  if (filter.renderMode === 'members' || mixed) return Boolean(member.visible)
  return Boolean(filter.visible)
}

function mixedGroup(members) {
  return members.length > 0
    && members.some((member) => member.visible)
    && members.some((member) => !member.visible)
}

export function renderUnitsFromFilters(filters, zoom) {
  const slots = stackingOrder(filters)
  const units = []
  const seen = new Set()
  const push = (source, base) => {
    if (!source?.id || !source.layers || seen.has(source.id)) return
    seen.add(source.id)
    units.push(unitFrom(source, { layers: source.layers, base, zIndex: slots.get(source.id) ?? -1 }))
  }
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      const members = filter.members || []
      const mixed = mixedGroup(members)
      for (const member of members) {
        if (!memberOn(filter, member, mixed) || !member.layers) continue
        if (!zoomInRange(member.minZoom, member.maxZoom, zoom)) continue
        push(member, member.base || filter.base)
      }
      continue
    }
    if (!filter.visible || !filter.layers) continue
    if (!zoomInRange(filter.minZoom, filter.maxZoom, zoom)) continue
    push(filter, filter.base)
  }
  return units
}

function placesOf(item) {
  const rows = Array.isArray(item?.footprintPoints) ? item.footprintPoints : []
  const places = []
  for (const row of rows) {
    const lon = finite(row?.lon)
    const lat = finite(row?.lat)
    if (lon == null || lat == null) continue
    const west = finite(row?.west) ?? lon
    const south = finite(row?.south) ?? lat
    const east = finite(row?.east) ?? lon
    const north = finite(row?.north) ?? lat
    places.push({ lon, lat, west, south, east, north })
  }
  return places
}

/**
 * Small marks stand in for a switched-on layer while the map is zoomed out past its Min
 * zoom — one mark per place where the layer has content. Shown from "Show from zoom" (or
 * any zoom when blank) up to Min zoom, where the layer itself takes over.
 */
function footprintWanted(item, zoom) {
  if (!item?.footprintEnabled || !placesOf(item).length) return false
  const minZoom = finite(item.minZoom)
  if (minZoom == null) return false
  return zoomInRange(item.footprintMinZoom, minZoom, zoom)
}

function markFrom(item) {
  return {
    id: item.id,
    label: item.label || item.id,
    icon: item.footprintIcon || '',
    minZoom: finite(item.minZoom),
    places: placesOf(item),
  }
}

/** Marks for layers that are switched on but not loading tiles at this zoom. */
export function footprintMarks(filters, zoom) {
  const marks = []
  const seen = new Set()
  const push = (item) => {
    if (seen.has(item.id) || !footprintWanted(item, zoom)) return
    seen.add(item.id)
    marks.push(markFrom(item))
  }
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      const members = filter.members || []
      const mixed = mixedGroup(members)
      for (const member of members) {
        if (memberOn(filter, member, mixed)) push(member)
      }
      continue
    }
    if (filter.visible) push(filter)
  }
  return marks
}
