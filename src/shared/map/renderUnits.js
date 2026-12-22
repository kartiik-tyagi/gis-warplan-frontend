/**
 * Catalog filters → paint jobs the map engine should request.
 * Default: combine members that share opacity, CQL, and base flag into one WMS LAYERS list
 * (GeoServer draws the first name at the bottom). Split only when opacity or CQL differ.
 * Layers outside min/max zoom are omitted. Footprints stand in below min zoom.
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

function memberOn(filter, member, mixed) {
  if (filter.renderMode === 'members' || mixed) return Boolean(member.visible)
  return Boolean(filter.visible)
}

function mixedGroup(members) {
  return members.length > 0
    && members.some((member) => member.visible)
    && members.some((member) => !member.visible)
}

function opacityKey(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '1.00'
  return Math.max(0, Math.min(1, number)).toFixed(2)
}

function fillCql(template, sideContext) {
  if (!template) return ''
  const sideId = sideContext?.sideId == null ? '' : String(sideContext.sideId)
  const sideCode = sideContext?.sideCode || ''
  return String(template).replaceAll('{sideId}', sideId).replaceAll('{sideCode}', sideCode)
}

function fillViewParams(template, sideContext) {
  return fillCql(template, sideContext)
}

/** Visible catalog members in top-first order, already inside the current zoom band. */
export function visibleMembers(filters, zoom) {
  const rows = []
  for (const filter of filters || []) {
    if (isGroupFilter(filter)) {
      const members = filter.members || []
      const mixed = mixedGroup(members)
      for (const member of members) {
        if (!memberOn(filter, member, mixed) || !member.layers) continue
        if (!zoomInRange(member.minZoom, member.maxZoom, zoom)) continue
        rows.push({
          ...member,
          base: Boolean(member.base || filter.base),
          opacity: member.opacity ?? filter.opacity ?? 1,
          groupId: filter.id,
        })
      }
      continue
    }
    if (!filter.visible || !filter.layers) continue
    if (!zoomInRange(filter.minZoom, filter.maxZoom, zoom)) continue
    rows.push(filter)
  }
  return rows
}

/**
 * One paint job per catalog layer. Draw order is bottom-first for OpenLayers z-index:
 * the first visible member in the top-first catalog list receives the highest z-index.
 */
export function composePaintJobs(filters, zoom, sideContext) {
  const members = visibleMembers(filters, zoom)
  const bottomFirst = [...members].reverse()
  return bottomFirst.map((member, index) => {
    const cql = fillCql(member.cqlFilter || member.cqlTemplate, sideContext)
    const viewParams = fillViewParams(member.viewParams, sideContext)
    return {
      id: `layer:${member.id}`,
      layerId: member.layerId ?? null,
      label: member.label || member.id,
      layers: member.layers,
      base: Boolean(member.base),
      transparent: member.transparent !== false,
      visible: true,
      opacity: Number(opacityKey(member.opacity)),
      zIndex: member.base ? -1000 - index : -1 - index,
      cqlFilter: cql,
      viewParams,
      wmsUrl: member.wmsUrl || '',
      wmtsUrl: member.wmtsUrl || '',
      styleName: member.styleName || '',
      defaultStyle: member.defaultStyle || '',
      format: member.format || 'image/png',
      wmtsAvailable: member.wmtsAvailable,
      queryable: member.queryable !== false,
      west: member.west ?? null,
      south: member.south ?? null,
      east: member.east ?? null,
      north: member.north ?? null,
    }
  })
}

/** @deprecated use composePaintJobs — kept so callers that still want one unit per member keep working. */
export function renderUnitsFromFilters(filters, zoom, sideContext) {
  return composePaintJobs(filters, zoom, sideContext)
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

export function allowedForSide(item, sideId) {
  const ids = item?.sideIds
  if (ids == null || ids === '' || (Array.isArray(ids) && !ids.length)) return true
  if (sideId == null || sideId === '') return true
  const wanted = String(sideId)
  const list = Array.isArray(ids) ? ids : String(ids).split(/[,;\s]+/).filter(Boolean)
  return list.some((id) => String(id) === wanted)
}

export function filterCatalogBySide(filters, sideId) {
  if (sideId == null || sideId === '') return filters || []
  return (filters || []).map((filter) => {
    if (isGroupFilter(filter)) {
      if (!allowedForSide(filter, sideId)) return null
      const members = (filter.members || []).filter((member) => allowedForSide(member, sideId))
      return { ...filter, members }
    }
    return allowedForSide(filter, sideId) ? filter : null
  }).filter(Boolean)
}
