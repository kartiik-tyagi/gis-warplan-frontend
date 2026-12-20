/** Indian Army land formations and units, from command down to section, with the sign drawn on the boundary. */
export const LAND_ECHELONS = [
  { id: 'command', label: 'Command', sign: '★★★★' },
  { id: 'corps', label: 'Corps', sign: '★★★' },
  { id: 'division', label: 'Division', sign: '★★' },
  { id: 'brigade', label: 'Brigade', sign: '★' },
  { id: 'battalion', label: 'Battalion', sign: 'II' },
  { id: 'company', label: 'Company', sign: 'I' },
  { id: 'platoon', label: 'Platoon', sign: '•••' },
  { id: 'section', label: 'Section', sign: '•' },
]

export const LAND_SHAPES = [
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'circle', label: 'Circle' },
  { id: 'line', label: 'Line' },
  { id: 'ray', label: 'Ray' },
]

export function echelonById(id) {
  return LAND_ECHELONS.find((row) => row.id === id) || null
}

/** Extend a two-point ray from its start through the second point to the edge of the view extent. */
export function extendRay(coordinates, extent) {
  if (!Array.isArray(coordinates) || coordinates.length < 2 || !extent) return coordinates
  const [x0, y0] = coordinates[0]
  const [x1, y1] = coordinates[coordinates.length - 1]
  const dx = x1 - x0
  const dy = y1 - y0
  if (dx === 0 && dy === 0) return coordinates
  const [minX, minY, maxX, maxY] = extent
  let t = Infinity
  if (dx > 0) t = Math.min(t, (maxX - x0) / dx)
  if (dx < 0) t = Math.min(t, (minX - x0) / dx)
  if (dy > 0) t = Math.min(t, (maxY - y0) / dy)
  if (dy < 0) t = Math.min(t, (minY - y0) / dy)
  if (!Number.isFinite(t) || t < 1) t = 1
  return [coordinates[0], [x0 + dx * t, y0 + dy * t]]
}

function linePoints(geometry) {
  if (!geometry) return []
  if (geometry.type === 'Polygon') return geometry.coordinates?.[0] || []
  if (geometry.type === 'MultiPolygon') return geometry.coordinates?.[0]?.[0] || []
  if (geometry.type === 'LineString') return geometry.coordinates || []
  if (geometry.type === 'MultiLineString') return geometry.coordinates?.[0] || []
  return []
}

/** Points on the boundary where the echelon sign is drawn, in the geometry's own coordinates. */
export function boundarySignPoints(geometry, count = 1) {
  const points = linePoints(geometry)
  if (points.length < 2) return []
  const lengths = []
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    const length = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    lengths.push(length)
    total += length
  }
  if (total <= 0) return []
  const closed = geometry.type === 'Polygon' || geometry.type === 'MultiPolygon'
  const wanted = closed ? Math.max(1, count) : Math.max(1, Math.min(count, 2))
  const result = []
  for (let n = 0; n < wanted; n += 1) {
    const fraction = closed ? (n + 0.5) / wanted : wanted === 1 ? 0.5 : 0.25 + (0.5 * n) / (wanted - 1)
    let target = total * fraction
    for (let i = 0; i < lengths.length; i += 1) {
      if (target <= lengths[i] || i === lengths.length - 1) {
        const ratio = lengths[i] === 0 ? 0 : Math.min(1, target / lengths[i])
        const a = points[i]
        const b = points[i + 1]
        result.push({
          coordinate: [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio],
          rotation: Math.atan2(b[1] - a[1], b[0] - a[0]),
        })
        break
      }
      target -= lengths[i]
    }
  }
  return result
}
