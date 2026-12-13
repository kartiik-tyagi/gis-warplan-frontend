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
 * Few OpenLayers tile layers instead of one per catalog row.
 * WMS paints the first LAYERS name underneath, so combined names are bottom-first.
 */
export function composePaintJobs(filters, zoom, sideContext) {
  const members = visibleMembers(filters, zoom)
  const jobs = []
  const buckets = new Map()

  const pushJob = (member) => {
    const cql = fillCql(member.cqlFilter || member.cqlTemplate, sideContext)
    const viewParams = fillViewParams(member.viewParams, sideContext)
    const key = `${member.base ? 'b' : 'o'}|${opacityKey(member.opacity)}|${cql}|${viewParams}|${member.transparent === false ? 0 : 1}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = {
        id: `job:${jobs.length}:${key}`,
        members: [],
        base: Boolean(member.base),
        opacity: Number(opacityKey(member.opacity)),
        transparent: member.transparent !== false,
        cqlFilter: cql,
        viewParams,
        zIndex: -1,
      }
      buckets.set(key, bucket)
      jobs.push(bucket)
    }
    bucket.members.push(member)
  }

  members.forEach(pushJob)

  return jobs.map((job, index) => {
    const names = job.members.map((member) => member.layers).filter(Boolean)
    const bottomFirst = [...names].reverse()
    const top = job.members[0]
    const count = bottomFirst.length
    const cql = job.cqlFilter || ''
    return {
      id: job.id,
      label: job.members.length === 1 ? (top.label || top.id) : `${job.members.length} layers`,
      layers: bottomFirst.join(','),
      base: job.base,
      transparent: job.transparent,
      visible: true,
      opacity: job.opacity,
      zIndex: job.base ? -1000 - index : -1 - index,
      cqlFilter: cql && count > 1 ? Array(count).fill(cql).join(';') : cql,
      viewParams: job.viewParams || '',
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
