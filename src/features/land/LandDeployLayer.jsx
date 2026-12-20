import { useEffect, useRef } from 'react'
import { useTheme } from '@mui/material/styles'
import GeoJSON from 'ol/format/GeoJSON'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import PointerInteraction from 'ol/interaction/Pointer'
import { fromLonLat } from 'ol/proj'
import { getCenter } from 'ol/extent'
import { Fill, Stroke, Style, Text } from 'ol/style'
import { useSessionStore } from '../session/useSessionStore'
import { isAdministrator, primarySideId } from '../../shared/auth/sessionScope'
import { boundarySignPoints, echelonById } from './landDeployModel'
import { useLandDeployStore } from './useLandDeployStore'
import { useDirectoryStore } from '../directory/useDirectoryStore'

const format = new GeoJSON()
const projection = { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }
const HIT_TOLERANCE = 10

function withAlpha(hex, opacity) {
  const value = String(hex || '#2f6fed')
  const match = /^#?([0-9a-f]{6})$/i.exec(value)
  const rgb = match ? match[1] : '2f6fed'
  const alpha = Math.round(Math.min(1, Math.max(0, opacity)) * 255).toString(16).padStart(2, '0')
  return `#${rgb}${alpha}`
}

function visibleDeployments(rows, session) {
  if (!session) return []
  if (isAdministrator(session)) return rows
  const sideId = primarySideId(session)
  if (!sideId) return []
  return rows.filter((row) => String(row.sideId) === String(sideId))
}

function readableRotation(angle) {
  let rotation = -angle
  if (rotation > Math.PI / 2) rotation -= Math.PI
  if (rotation < -Math.PI / 2) rotation += Math.PI
  return rotation
}

function shapeStyle(color, closed) {
  return new Style({
    stroke: new Stroke({ color, width: 2.5 }),
    fill: closed ? new Fill({ color: withAlpha(color, 0.12) }) : undefined,
  })
}

function signStyle(sign, color, rotation, halo, fontFamily) {
  return new Style({
    text: new Text({
      text: sign,
      font: `bold 15px ${fontFamily || 'sans-serif'}`,
      rotation: readableRotation(rotation),
      fill: new Fill({ color }),
      stroke: new Stroke({ color: halo, width: 4 }),
    }),
  })
}

function pixelDistance(map, a, b) {
  const pa = map.getPixelFromCoordinate(a)
  const pb = map.getPixelFromCoordinate(b)
  if (!pa || !pb) return Infinity
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1])
}

function lineVertices(geometry) {
  if (geometry.getType() === 'LineString') return geometry.getCoordinates()
  if (geometry.getType() === 'MultiLineString') return geometry.getCoordinates().flat()
  return []
}

function distanceBetween(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** Insert the grabbed boundary point so the stretch starts exactly where the pointer went down. */
function insertGrabPoint(points, coordinate, closed) {
  const source = points.map((point) => point.slice())
  const limit = closed ? source.length - 1 : source.length - 1
  let best = { distance: Infinity, index: 0, point: source[0] }
  for (let i = 0; i < limit; i += 1) {
    const a = source[i]
    const b = source[i + 1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const lengthSq = dx * dx + dy * dy
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((coordinate[0] - a[0]) * dx + (coordinate[1] - a[1]) * dy) / lengthSq))
    const point = [a[0] + dx * t, a[1] + dy * t]
    const distance = distanceBetween(point, coordinate)
    if (distance < best.distance) best = { distance, index: i, point }
  }
  const before = source[best.index]
  const after = source[best.index + 1]
  let grabIndex = best.index
  if (distanceBetween(best.point, after) < 1e-6) {
    grabIndex = best.index + 1
  } else if (distanceBetween(best.point, before) >= 1e-6) {
    source.splice(best.index + 1, 0, best.point)
    grabIndex = best.index + 1
  }
  return { points: source, grabIndex }
}

/**
 * Pull the boundary near the grabbed point. Points farther along the boundary
 * move less, and the opposite side stays where it was.
 */
function stretchLocally(points, grabIndex, dx, dy, closed) {
  const count = closed ? points.length - 1 : points.length
  if (count < 2) return points

  const cumulative = [0]
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + distanceBetween(points[i - 1], points[i]))
  }
  const total = cumulative[cumulative.length - 1]
  if (total <= 0) return points

  const influence = closed ? total * 0.22 : total * 0.35
  const grabDistance = cumulative[Math.min(grabIndex, cumulative.length - 1)]

  const moved = points.map((point, index) => {
    const along = cumulative[index]
    let separation = Math.abs(along - grabDistance)
    if (closed) separation = Math.min(separation, total - separation)
    if (separation >= influence) return point.slice()
    const weight = 0.5 * (1 + Math.cos((Math.PI * separation) / influence))
    return [point[0] + dx * weight, point[1] + dy * weight, ...point.slice(2)]
  })

  if (closed && moved.length > 1) moved[moved.length - 1] = moved[0].slice()
  return moved
}

/**
 * Stretch a closed shape from the grabbed boundary point toward the pointer.
 * The opposite side stays fixed, so the whole shape does not grow or shrink.
 */
function stretchFromGrabbedSide(points, grab, pointer, center) {
  const anchor = [2 * center[0] - grab[0], 2 * center[1] - grab[1]]
  const axisX = grab[0] - anchor[0]
  const axisY = grab[1] - anchor[1]
  const axisLength = axisX * axisX + axisY * axisY
  if (axisLength === 0) return points

  const targetX = pointer[0] - anchor[0]
  const targetY = pointer[1] - anchor[1]

  const moved = points.map((point) => {
    const relX = point[0] - anchor[0]
    const relY = point[1] - anchor[1]
    const parallel = (relX * axisX + relY * axisY) / axisLength
    const perpX = relX - parallel * axisX
    const perpY = relY - parallel * axisY
    return [
      anchor[0] + perpX + parallel * targetX,
      anchor[1] + perpY + parallel * targetY,
      ...point.slice(2),
    ]
  })
  if (moved.length > 1) moved[moved.length - 1] = moved[0].slice()
  return moved
}

export function LandDeployLayer({ map }) {
  const deployments = useLandDeployStore((state) => state.deployments)
  const landDraft = useDirectoryStore((state) => state.landDraft)
  const tool = useDirectoryStore((state) => state.tool)
  const session = useSessionStore((state) => state.session)
  const theme = useTheme()
  const sourceRef = useRef(null)
  const layerRef = useRef(null)
  const halo = theme.palette.background.paper
  const draftColor = theme.palette.warning.main
  const fontFamily = theme.typography.fontFamily

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    sourceRef.current = source
    const layer = new VectorLayer({
      source,
      zIndex: 37,
      style: (feature) => feature.get('style'),
    })
    layerRef.current = layer
    map.addLayer(layer)
    return () => {
      map.removeLayer(layer)
      sourceRef.current = null
      layerRef.current = null
    }
  }, [map])

  useEffect(() => {
    const source = sourceRef.current
    if (!source) return
    source.clear()
    if (landDraft?.geometry) {
      try {
        const draft = format.readFeature({ type: 'Feature', geometry: landDraft.geometry, properties: {} }, projection)
        draft.set('landDraft', true)
        draft.set('style', new Style({
          stroke: new Stroke({ color: draftColor, width: 2.5, lineDash: [8, 5] }),
          fill: landDraft.geometry.type === 'Polygon' ? new Fill({ color: withAlpha(draftColor, 0.15) }) : undefined,
        }))
        source.addFeature(draft)
      } catch {
        // ignore invalid draft geometry
      }
    }
    visibleDeployments(deployments, session).forEach((row) => {
      if (!row.geometry) return
      const color = row.colour || theme.palette.primary.main
      const closed = row.geometry.type === 'Polygon' || row.geometry.type === 'MultiPolygon'
      let feature
      try {
        feature = format.readFeature({ type: 'Feature', geometry: row.geometry, properties: {} }, projection)
      } catch {
        return
      }
      feature.set('landId', row.id)
      feature.set('landShape', row.shape)
      feature.set('style', shapeStyle(color, closed))
      source.addFeature(feature)

      const sign = echelonById(row.echelonId)?.sign
      if (!sign) return
      boundarySignPoints(row.geometry, 1).forEach((place) => {
        const marker = new Feature({ geometry: new Point(fromLonLat(place.coordinate)) })
        marker.set('landSign', true)
        marker.set('style', signStyle(sign, color, place.rotation, halo, fontFamily))
        source.addFeature(marker)
      })
    })
  }, [deployments, session, landDraft, halo, draftColor, fontFamily, theme.palette.primary.main])

  useEffect(() => {
    if (!map || tool !== 'edit') return undefined
    let drag = null

    const featureAt = (pixel) => {
      let found = null
      map.forEachFeatureAtPixel(
        pixel,
        (feature) => {
          if (feature.get('landId') && !feature.get('landSign') && !feature.get('landDraft')) {
            found = feature
            return true
          }
          return false
        },
        {
          hitTolerance: HIT_TOLERANCE,
          layerFilter: (layer) => layer === layerRef.current,
        },
      )
      return found
    }

    const save = (feature) => {
      const id = feature.get('landId')
      if (!id) return
      const geometry = format.writeGeometryObject(feature.getGeometry(), projection)
      useLandDeployStore.getState().updateGeometry(id, geometry)
    }

    const interaction = new PointerInteraction({
      handleDownEvent(event) {
        const feature = featureAt(event.pixel)
        if (!feature) return false
        const geometry = feature.getGeometry()
        const coordinate = event.coordinate
        const closest = geometry.getClosestPoint(coordinate)
        const boundaryDistance = pixelDistance(map, coordinate, closest)
        const type = geometry.getType()
        const closed = type === 'Polygon' || type === 'MultiPolygon'
        const inside = closed && geometry.intersectsCoordinate(coordinate)
        const nearBoundary = boundaryDistance <= HIT_TOLERANCE

        let mode = 'move'
        let vertexIndex = -1
        if (closed && nearBoundary) {
          mode = 'resize'
        } else if (!closed) {
          const vertices = lineVertices(geometry)
          let best = Infinity
          vertices.forEach((vertex, index) => {
            const distance = pixelDistance(map, coordinate, vertex)
            if (distance < best) {
              best = distance
              vertexIndex = index
            }
          })
          if (best <= HIT_TOLERANCE) mode = 'vertex'
          else if (nearBoundary) mode = 'move'
          else return false
        } else if (!inside) {
          return false
        }

        let stretch = null
        if (mode === 'resize' && type === 'Polygon') {
          stretch = insertGrabPoint(geometry.getCoordinates()[0], closest, true)
        } else if (!closed && nearBoundary && mode !== 'vertex' && type === 'LineString') {
          mode = 'stretch'
          stretch = insertGrabPoint(geometry.getCoordinates(), closest, false)
        }

        drag = {
          feature,
          mode: stretch && closed ? 'stretch' : mode,
          vertexIndex,
          stretch,
          closed,
          grab: closest.slice(),
          center: getCenter(geometry.getExtent()),
          start: coordinate.slice(),
          original: geometry.clone(),
        }
        return true
      },
      handleDragEvent(event) {
        if (!drag) return
        const { feature, original, mode, start, vertexIndex, stretch, closed, grab, center } = drag
        const coordinate = event.coordinate
        const next = original.clone()
        const dx = coordinate[0] - start[0]
        const dy = coordinate[1] - start[1]

        if (mode === 'move') {
          next.translate(dx, dy)
        } else if (mode === 'stretch' && stretch && closed) {
          const moved = stretchFromGrabbedSide(stretch.points, grab, coordinate, center)
          next.setCoordinates([moved, ...next.getCoordinates().slice(1)])
        } else if (mode === 'stretch' && stretch) {
          const moved = stretchLocally(stretch.points, stretch.grabIndex, dx, dy, closed)
          if (next.getType() === 'Polygon') next.setCoordinates([moved, ...next.getCoordinates().slice(1)])
          else next.setCoordinates(moved)
        } else if (mode === 'resize') {
          next.translate(dx, dy)
        } else if (mode === 'vertex') {
          if (next.getType() === 'LineString') {
            const coordinates = next.getCoordinates().map((point) => point.slice())
            if (coordinates[vertexIndex]) {
              coordinates[vertexIndex] = [coordinate[0], coordinate[1], ...coordinates[vertexIndex].slice(2)]
              next.setCoordinates(coordinates)
            }
          } else {
            next.translate(dx, dy)
          }
        }
        feature.setGeometry(next)
      },
      handleUpEvent() {
        if (drag) save(drag.feature)
        drag = null
        return false
      },
    })
    map.addInteraction(interaction)
    return () => {
      map.removeInteraction(interaction)
      drag = null
    }
  }, [map, tool])

  return null
}
