import { useEffect, useRef } from 'react'
import Draw, { createBox } from 'ol/interaction/Draw'
import Modify from 'ol/interaction/Modify'
import Select from 'ol/interaction/Select'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import GeoJSON from 'ol/format/GeoJSON'
import Point from 'ol/geom/Point'
import Polygon from 'ol/geom/Polygon'
import { fromCircle } from 'ol/geom/Polygon'
import { getCenter } from 'ol/extent'
import { fromLonLat, toLonLat } from 'ol/proj'
import { getArea, getLength } from 'ol/sphere'
import { Circle as CircleStyle, Fill, RegularShape, Stroke, Style, Text } from 'ol/style'
import { click } from 'ol/events/condition'
import { locationPickedJustNow, useLocationPick } from '../shared/map/useLocationPick'
import { mapDrawingActive } from '../shared/map/mapDrawing'
import { usePolygonDraw } from '../shared/map/usePolygonDraw'
import * as api from '../shared/api/client'
import { useCommit, useDirectoryStore } from '../features/directory/useDirectoryStore'
import { extendRay } from '../features/land/landDeployModel'
import { useSessionStore } from '../features/session/useSessionStore'

function mapFormArmed() {
  return useLocationPick.getState().armed || usePolygonDraw.getState().armed || locationPickedJustNow()
}

const DRAW_TYPES = {
  unit: 'Point',
  point: 'Point',
  stamp: 'Point',
  symbol: 'Point',
  route: 'LineString',
  line: 'LineString',
  arrow: 'LineString',
  ray: 'LineString',
  'measure-line': 'LineString',
  zone: 'Polygon',
  polygon: 'Polygon',
  'measure-area': 'Polygon',
  freehand: 'LineString',
  circle: 'Circle',
  ellipse: 'Circle',
  rectangle: 'Circle',
}

const format = new GeoJSON()
const projection = { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }

function withAlpha(hex, opacity) {
  const value = Math.round(Math.min(1, Math.max(0, Number(opacity) || 0)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${value}`
}

/** Draw an ellipse while the pointer moves, using the same proportions as the finished shape. */
function createEllipse(coordinates, geometry) {
  const center = coordinates[0]
  const edge = coordinates[coordinates.length - 1] || center
  const radius = Math.hypot(edge[0] - center[0], edge[1] - center[1])
  const ring = []
  for (let i = 0; i <= 64; i += 1) {
    const angle = (i / 64) * Math.PI * 2
    ring.push([
      center[0] + Math.cos(angle) * radius * 1.6,
      center[1] + Math.sin(angle) * radius * 0.7,
    ])
  }
  if (!geometry) return new Polygon([ring])
  geometry.setCoordinates([ring])
  return geometry
}

function readGeometry(tool, geometry) {
  if (tool === 'ellipse' && geometry.getType() === 'Circle') {
    const polygon = fromCircle(geometry, 48)
    const center = geometry.getCenter()
    polygon.setCoordinates([
      polygon.getCoordinates()[0].map(([x, y]) => [center[0] + (x - center[0]) * 1.6, center[1] + (y - center[1]) * 0.7]),
    ])
    return format.writeGeometryObject(polygon, projection)
  }
  const geom = geometry.getType() === 'Circle' ? fromCircle(geometry, 48) : geometry
  return format.writeGeometryObject(geom, projection)
}

function styleFor(feature, marks) {
  const color = feature.get('color') || marks.objective
  const kind = feature.get('kind')
  if (kind === 'point') {
    return new Style({
      image: new CircleStyle({
        radius: 7,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: marks.halo, width: 1.5 }),
      }),
      text: new Text({
        text: feature.get('label') || '',
        offsetY: -14,
        font: '12px sans-serif',
        fill: new Fill({ color: marks.halo }),
        stroke: new Stroke({ color: marks.outline, width: 3 }),
      }),
    })
  }
  const styles = [
    new Style({
      stroke: new Stroke({ color, width: Number(feature.get('width') || 2) }),
      fill: new Fill({ color: withAlpha(color, feature.get('opacity') ?? 0.2) }),
      text: feature.get('label')
        ? new Text({
            text: feature.get('label'),
            font: '12px sans-serif',
            fill: new Fill({ color: marks.halo }),
            stroke: new Stroke({ color: marks.outline, width: 3 }),
          })
        : undefined,
    }),
  ]
  if (kind === 'arrow') {
    const coordinates = feature.getGeometry().getCoordinates()
    const end = coordinates[coordinates.length - 1]
    const previous = coordinates[coordinates.length - 2] || end
    const rotation = Math.atan2(end[0] - previous[0], end[1] - previous[1])
    styles.push(
      new Style({
        geometry: new Point(end),
        image: new RegularShape({ points: 3, radius: 8, fill: new Fill({ color }), rotation }),
      }),
    )
  }
  return styles
}

function addFeature(source, item, kind) {
  const feature = format.readFeature(
    { type: 'Feature', id: item.id, geometry: item.geometry, properties: {} },
    projection,
  )
  feature.setId(item.id)
  feature.set('kind', kind)
  feature.set('collection', item.collection)
  feature.set('label', item.label || '')
  feature.set('color', item.color)
  feature.set('width', item.width)
  feature.set('opacity', item.opacity)
  feature.set('sideId', item.sideId || '')
  source.addFeature(feature)
}

export function MapWorkbench({ map }) {
  const data = useDirectoryStore((state) => state.data)
  const revision = useDirectoryStore((state) => state.revision)
  const surface = useDirectoryStore((state) => state.surface)
  const tool = useDirectoryStore((state) => state.tool)
  const curved = useDirectoryStore((state) => state.curved)
  const stampId = useDirectoryStore((state) => state.stampId)
  const symbolId = useDirectoryStore((state) => state.symbolId)
  const graphicQuery = useDirectoryStore((state) => state.graphicQuery)
  const setPending = useDirectoryStore((state) => state.setPending)
  const setMeasureHold = useDirectoryStore((state) => state.setMeasureHold)
  const select = useDirectoryStore((state) => state.select)
  const commit = useCommit()
  const userId = useSessionStore((state) => state.session?.profile?.id)
  const home = useSessionStore((state) => state.session?.mapView)
  const saved = useRef(false)
  const sourceRef = useRef(null)
  const layerRef = useRef(null)

  useEffect(() => {
    if (!map || !data?.settings) return
    const token = data.settings.homeToken
    if (!token) return
    map.getView().animate({
      center: fromLonLat([Number(home?.longitude) || 0, Number(home?.latitude) || 0]),
      zoom: Number(data.settings.defaultZoom) || 5,
      duration: 350,
    })
  }, [map, data?.settings?.homeToken])

  useEffect(() => {
    if (!map || !userId || !data?.flags?.mapSettings) return undefined
    let timer = 0
    const save = () => {
      // Saving the view bumps workbench revision; skip while sketching so Draw is not remounted.
      if (mapDrawingActive(map)) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (mapDrawingActive(map)) return
        const view = map.getView()
        const center = view.getCenter()
        if (!center) return
        const [longitude, latitude] = toLonLat(center)
        commit((id) => api.saveMapView(id, surface, { longitude, latitude, zoom: view.getZoom() || 5 }))
      }, 500)
    }
    map.on('moveend', save)
    return () => {
      window.clearTimeout(timer)
      map.un('moveend', save)
    }
  }, [map, userId, surface, data?.flags?.mapSettings, commit])

  // Feature layer only — refresh data without tearing down Draw mid-sketch.
  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    const layer = new VectorLayer({
      source,
      style: (feature) => {
        const marks = useDirectoryStore.getState().data?.marks
        if (!marks) return null
        return styleFor(feature, marks)
      },
    })
    sourceRef.current = source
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
    if (!source || !data?.marks) return
    source.clear()
    const sideColor = (sideId) => data.sides.find((side) => side.id === sideId)?.color || data.marks.objective
    if (surface === 'planning') {
      const query = graphicQuery
      for (const graphic of data.graphics) {
        const mine = graphic.ownerId === userId
        const shared = graphic.properties.sharedWith?.includes(userId)
        if (data.planView === 'shared' ? !shared || mine : !mine) continue
        if (query.layer && !(graphic.properties.layer || '').includes(query.layer)) continue
        if (query.phase && !(graphic.properties.phase || '').includes(query.phase)) continue
        addFeature(
          source,
          {
            ...graphic,
            collection: 'graphic',
            label: graphic.properties.echelonId || graphic.properties.stampId || graphic.properties.symbolId || graphic.name,
            color: graphic.properties.strokeColor,
            width: graphic.properties.strokeWidth,
            opacity: graphic.properties.fillOpacity,
          },
          graphic.shapeType === 'arrow' ? 'arrow' : graphic.shapeType === 'point' || graphic.shapeType === 'stamp' || graphic.shapeType === 'symbol' ? 'point' : 'area',
        )
      }
    } else {
      for (const feature of data.features) {
        if (feature.featureType === 'unit' && !data.showSides) continue
        addFeature(
          source,
          {
            ...feature,
            collection: 'feature',
            label: feature.name,
            color: sideColor(feature.sideId),
            opacity: feature.featureType === 'zone' ? 0.25 : 0,
          },
          feature.featureType === 'unit' ? 'point' : 'area',
        )
      }
      if (data.replay?.positions?.length) {
        for (const marker of data.replay.positions) {
          addFeature(source, { id: `replay-${marker.id}`, geometry: { type: 'Point', coordinates: [marker.lon, marker.lat] }, label: marker.name, color: data.marks.replay, collection: 'replay' }, 'point')
        }
      }
      for (const marker of data.scenario?.markers || []) {
        if (!data.flags.scenarioPlayback) continue
        addFeature(source, { id: marker.id, geometry: { type: 'Point', coordinates: [marker.lon, marker.lat] }, label: marker.name, color: marker.color, collection: 'scenario' }, 'point')
      }
    }
  }, [map, revision, surface, userId, graphicQuery, data])

  // Draw / edit / select — only recreate when the tool (or draw options) change.
  useEffect(() => {
    if (!map) return undefined
    const source = sourceRef.current
    const layer = layerRef.current
    if (!source || !layer) return undefined

    const interactions = []
    const track = (interaction) => {
      interactions.push(interaction)
      map.addInteraction(interaction)
    }

    if (DRAW_TYPES[tool]) {
      const isMeasure = tool === 'measure-line' || tool === 'measure-area'
      // Sketch source is temporary (Draw overlay only). Finished measures go to measureHold.
      const sketchSource = new VectorSource()
      const draw = new Draw({
        source: sketchSource,
        type: DRAW_TYPES[tool],
        freehand: tool === 'freehand',
        geometryFunction: tool === 'rectangle' ? createBox() : tool === 'ellipse' ? createEllipse : undefined,
        maxPoints: tool === 'ray' ? 2 : undefined,
        condition: () => !mapFormArmed(),
      })
      draw.on('drawend', (event) => {
        let geometry = readGeometry(tool, event.feature.getGeometry())
        if (tool === 'ray' && geometry?.type === 'LineString') {
          geometry = {
            ...geometry,
            coordinates: extendRay(geometry.coordinates, (() => {
              const extent = map.getView().calculateExtent(map.getSize())
              const bottomLeft = toLonLat([extent[0], extent[1]])
              const topRight = toLonLat([extent[2], extent[3]])
              return [bottomLeft[0], bottomLeft[1], topRight[0], topRight[1]]
            })()),
          }
        }
        if (isMeasure) {
          const geom = event.feature.getGeometry()
          const value = tool === 'measure-line' ? getLength(geom) : getArea(geom)
          const text = tool === 'measure-line' ? `${(value / 1000).toFixed(2)} km` : `${(value / 1e6).toFixed(2)} km²`
          const durationSec = Number(useDirectoryStore.getState().measureDurationSec)
          setMeasureHold({
            type: geom.getType(),
            coordinates: geom.getCoordinates(),
            label: text,
            durationSec: Number.isFinite(durationSec) ? durationSec : 5,
          })
          queueMicrotask(() => sketchSource.clear())
          return
        }
        if (useDirectoryStore.getState().drawingFor === 'land') {
          useDirectoryStore.getState().setLandDraft({
            shape: tool,
            geometry,
          })
          queueMicrotask(() => sketchSource.clear())
          return
        }
        if (useDirectoryStore.getState().drawingFor === 'air') {
          const geom = format.readGeometry(geometry)
          const [longitude, latitude] = getCenter(geom.getExtent())
          useDirectoryStore.getState().setAirDraft({
            shape: tool,
            geometry,
            latitude: Number(latitude.toFixed(4)),
            longitude: Number(longitude.toFixed(4)),
          })
          queueMicrotask(() => sketchSource.clear())
          return
        }
        if (surface === 'planning') setPending({ surface, shapeType: tool, geometry, stampId, symbolId })
        else setPending({ surface: 'picture', featureType: tool === 'unit' ? 'unit' : tool === 'route' ? 'route' : 'zone', geometry, curved })
      })
      track(draw)
    } else if (tool === 'edit') {
      const modify = new Modify({
        source,
        condition: () => !mapFormArmed(),
      })
      modify.on('modifyend', (event) => {
        const feature = event.features?.item(0)
        if (!feature || feature.get('collection') === 'replay' || feature.get('collection') === 'scenario') return
        const geometry = format.writeGeometryObject(feature.getGeometry(), projection)
        const id = feature.getId()
        if (surface === 'planning') commit((user) => api.updateGraphic(user, id, { geometry }))
        else commit((user) => api.updateFeature(user, id, { geometry }))
      })
      track(modify)
    } else if (tool === 'select') {
      const picker = new Select({
        condition: (event) => click(event) && !mapFormArmed(),
        layers: [layer],
      })
      picker.on('select', (event) => {
        const feature = event.selected[0]
        if (!feature) return
        select(feature.getId(), true)
      })
      track(picker)
    }

    return () => {
      for (const interaction of interactions) {
        map.removeInteraction(interaction)
      }
    }
  }, [map, tool, curved, stampId, symbolId, surface, setPending, setMeasureHold, select, commit])

  useEffect(() => {
    if (!map || !data?.settings?.views || saved.current) return
    const view = data.settings.views[surface]
    if (!view) return
    saved.current = true
    map.getView().setCenter(fromLonLat([view.longitude, view.latitude]))
    map.getView().setZoom(view.zoom)
  }, [map, data?.settings?.views, surface])

  return null
}
