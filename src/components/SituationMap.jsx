import { useEffect, useRef } from 'react'
import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import TileWMS from 'ol/source/TileWMS'
import VectorSource from 'ol/source/Vector'
import Feature from 'ol/Feature'
import Polygon from 'ol/geom/Polygon'
import Point from 'ol/geom/Point'
import { Style, Stroke, Fill, Circle as CircleStyle } from 'ol/style'
import Zoom from 'ol/control/Zoom'
import ScaleLine from 'ol/control/ScaleLine'
import { fromLonLat, toLonLat } from 'ol/proj'
import { Box } from '@mui/material'
import 'ol/ol.css'
import { useLocationPick } from '../shared/map/useLocationPick'
import { loadIcon, mapSymbol } from './orbatMarkers'

const FRAME_BUDGET_MS = 8

function createTileLayer(serviceUrl, filter) {
  if (!serviceUrl || !filter?.layers) return null
  const layer = new TileLayer({
    source: new TileWMS({
      url: serviceUrl,
      params: {
        LAYERS: filter.layers,
        TILED: true,
        VERSION: '1.1.1',
        TRANSPARENT: Boolean(filter.transparent),
      },
      serverType: 'geoserver',
      transition: 0,
      cacheSize: 128,
      hidpi: false,
    }),
    preload: 0,
    visible: filter.visible !== false,
    opacity: filter.opacity ?? 1,
    zIndex: 0,
  })
  layer.set('filterId', filter.id)
  layer.set('wmsLayers', filter.layers)
  layer.set('transparent', Boolean(filter.transparent))
  layer.set('base', Boolean(filter.base))
  layer.set('sortOrder', filter.sortOrder ?? 0)
  return layer
}

function overlayIndex(map) {
  const arr = map.getLayers().getArray()
  const idx = arr.findIndex((layer) => !layer.get('filterId'))
  return idx < 0 ? arr.length : idx
}

/** WMS layers under every non-tile layer, smaller sortOrder underneath. */
function orderWms(map, wanted) {
  const collection = map.getLayers()
  const overlays = collection.getArray().filter((layer) => !layer.get('filterId'))
  const byId = new Map(
    collection.getArray().filter((layer) => layer.get('filterId')).map((layer) => [layer.get('filterId'), layer]),
  )
  const next = []
  for (const filter of wanted) {
    const layer = byId.get(filter.id)
    if (layer) next.push(layer)
  }
  next.push(...overlays)
  for (let index = 0; index < next.length; index += 1) {
    if (collection.item(index) === next[index]) continue
    collection.remove(next[index])
    collection.insertAt(index, next[index])
  }
}

/**
 * Add or refresh tile layers a few at a time so one click cannot hold the UI thread.
 * Returns a cancel function. Tile downloads themselves stay on the browser network stack.
 */
function scheduleLayerSync(map, serviceUrl, layers) {
  let cancelled = false
  const wanted = [...(layers || [])].sort((left, right) => {
    if (Boolean(left.base) !== Boolean(right.base)) return left.base ? -1 : 1
    return (left.sortOrder ?? 0) - (right.sortOrder ?? 0)
  })
  const wantedIds = new Set(wanted.map((item) => item.id))
  for (const layer of [...map.getLayers().getArray()]) {
    const id = layer.get('filterId')
    if (id && !wantedIds.has(id)) map.removeLayer(layer)
  }
  let index = 0
  const step = () => {
    if (cancelled) return
    const started = performance.now()
    while (index < wanted.length && performance.now() - started < FRAME_BUDGET_MS) {
      const filter = wanted[index]
      index += 1
      const current = map.getLayers().getArray().find((layer) => layer.get('filterId') === filter.id)
      const needsRebuild = !current
        || current.get('wmsLayers') !== filter.layers
        || Boolean(current.get('transparent')) !== Boolean(filter.transparent)
        || Boolean(current.get('base')) !== Boolean(filter.base)
      if (needsRebuild) {
        if (current) map.removeLayer(current)
        const created = createTileLayer(serviceUrl, filter)
        if (created) map.getLayers().insertAt(overlayIndex(map), created)
      } else {
        current.setVisible(filter.visible !== false)
        current.setOpacity(filter.opacity ?? 1)
        current.set('sortOrder', filter.sortOrder ?? 0)
      }
    }
    if (index < wanted.length) requestAnimationFrame(step)
    else orderWms(map, wanted)
  }
  requestAnimationFrame(step)
  return () => {
    cancelled = true
  }
}

function ring(west, south, east, north) {
  return [
    fromLonLat([west, south]),
    fromLonLat([east, south]),
    fromLonLat([east, north]),
    fromLonLat([west, north]),
    fromLonLat([west, south]),
  ]
}

const boxStyle = new Style({
  stroke: new Stroke({ color: 'rgba(25, 118, 210, 0.9)', width: 1.5, lineDash: [6, 4] }),
  fill: new Fill({ color: 'rgba(25, 118, 210, 0.08)' }),
})

const dotStyle = new Style({
  image: new CircleStyle({
    radius: 5,
    fill: new Fill({ color: 'rgba(25, 118, 210, 0.95)' }),
    stroke: new Stroke({ color: '#fff', width: 1.5 }),
  }),
})

function paintMarks(source, marks, iconStyles) {
  source.clear()
  for (const mark of marks || []) {
    const box = new Feature({ geometry: new Polygon([ring(mark.west, mark.south, mark.east, mark.north)]) })
    box.setStyle(boxStyle)
    const point = new Feature({
      geometry: new Point(fromLonLat([(mark.west + mark.east) / 2, (mark.south + mark.north) / 2])),
    })
    const icon = mark.icon && iconStyles.get(mark.icon)
    point.setStyle(icon ? new Style({ image: icon }) : dotStyle)
    source.addFeature(box)
    source.addFeature(point)
  }
}

export default function SituationMap({ view, serviceUrl, layers, marks, resetToken, onPointer, onZoom, onView, onMap, focusKey = null, showControls = true, label = 'Situation map' }) {
  const targetRef = useRef(null)
  const mapRef = useRef(null)
  const viewRef = useRef(view)
  const layersRef = useRef(layers)
  const marksRef = useRef(marks)
  const serviceRef = useRef(serviceUrl)
  const footprintSource = useRef(null)
  const iconStyles = useRef(new Map())
  const onPointerRef = useRef(onPointer)
  const onZoomRef = useRef(onZoom)
  const onViewRef = useRef(onView)
  const onMapRef = useRef(onMap)
  const skipReset = useRef(true)
  viewRef.current = view
  layersRef.current = layers
  marksRef.current = marks
  serviceRef.current = serviceUrl
  const layerKey = (layers || [])
    .map((layer) => `${layer.id}:${layer.layers}:${layer.transparent ? 1 : 0}:${layer.base ? 1 : 0}:${layer.sortOrder ?? 0}`)
    .join('|')
  const visibilityKey = (layers || []).map((layer) => `${layer.id}:${layer.visible ? 1 : 0}:${layer.opacity ?? 1}`).join('|')
  const markKey = (marks || []).map((mark) => `${mark.id}:${mark.west}:${mark.south}:${mark.east}:${mark.north}:${mark.icon || ''}`).join('|')

  useEffect(() => {
    onPointerRef.current = onPointer
    onZoomRef.current = onZoom
    onViewRef.current = onView
    onMapRef.current = onMap
  })

  useEffect(() => {
    const home = viewRef.current || {}
    const footprints = new VectorSource()
    footprintSource.current = footprints
    const footprintLayer = new VectorLayer({
      source: footprints,
      updateWhileAnimating: false,
      updateWhileInteracting: false,
    })
    footprintLayer.set('role', 'footprint')
    footprintLayer.setZIndex(1)
    const map = new Map({
      target: targetRef.current,
      layers: [footprintLayer],
      controls: showControls
        ? [new Zoom(), new ScaleLine({ units: 'metric', bar: true, steps: 4, text: true, minWidth: 100 })]
        : [],
      view: new View({
        center: fromLonLat([Number(home.longitude) || 0, Number(home.latitude) || 0]),
        zoom: Number(home.zoom) || 5,
        minZoom: Number(home.minZoom) || 1,
        maxZoom: Number(home.maxZoom) || 18,
      }),
      maxTilesLoading: 4,
    })
    mapRef.current = map
    onMapRef.current?.(map)

    let pointerFrame = 0
    let pendingCoordinate = null
    map.on('pointermove', (event) => {
      if (event.dragging) return
      pendingCoordinate = event.coordinate
      if (pointerFrame) return
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0
        if (!pendingCoordinate) return
        const [longitude, latitude] = toLonLat(pendingCoordinate)
        pendingCoordinate = null
        onPointerRef.current?.({ latitude, longitude })
      })
    })
    map.on('singleclick', (event) => {
      const [longitude, latitude] = toLonLat(event.coordinate)
      useLocationPick.getState().offer(latitude, longitude)
    })

    const publishZoom = () => {
      const mapView = map.getView()
      const zoom = mapView.getZoom()
      const resolution = mapView.getResolution() ?? null
      const rounded = zoom == null ? null : Math.round(zoom * 10) / 10
      onViewRef.current?.({ zoom: rounded, resolution })
      if (rounded != null) onZoomRef.current?.(rounded)
    }
    map.getView().on('change:resolution', publishZoom)
    publishZoom()

    const observer = new ResizeObserver(() => map.updateSize())
    if (targetRef.current) observer.observe(targetRef.current)

    return () => {
      if (pointerFrame) cancelAnimationFrame(pointerFrame)
      observer.disconnect()
      onMapRef.current?.(null)
      map.setTarget(null)
      mapRef.current = null
      footprintSource.current = null
    }
  }, [serviceUrl, showControls])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return undefined
    return scheduleLayerSync(map, serviceUrl, layersRef.current)
  }, [layerKey, serviceUrl])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const current = layersRef.current || []
    map.getLayers().forEach((layer) => {
      const id = layer.get('filterId')
      if (!id) return
      const match = current.find((item) => item.id === id)
      if (match) {
        layer.setVisible(Boolean(match.visible))
        layer.setOpacity(match.opacity ?? 1)
      }
    })
  }, [visibilityKey])

  useEffect(() => {
    const source = footprintSource.current
    if (!source) return undefined
    let live = true
    const pending = [...new Set((marks || []).map((mark) => mark.icon).filter(Boolean))]
      .filter((path) => !iconStyles.current.has(path))
    Promise.all(pending.map((path) => loadIcon(path, null).then((record) => {
      const symbol = mapSymbol(record)
      if (symbol?.image) iconStyles.current.set(path, symbol.image)
    }))).finally(() => {
      if (live && footprintSource.current) paintMarks(footprintSource.current, marksRef.current, iconStyles.current)
    })
    paintMarks(source, marks, iconStyles.current)
    return () => {
      live = false
    }
  }, [markKey, marks])

  useEffect(() => {
    if (skipReset.current) {
      skipReset.current = false
      return
    }
    const map = mapRef.current
    const home = viewRef.current
    if (!map || !home) return
    map.getView().animate({
      center: fromLonLat([Number(home.longitude) || 0, Number(home.latitude) || 0]),
      zoom: Number(home.zoom) || 5,
      duration: 350,
    })
  }, [resetToken])

  const focusSeen = useRef(focusKey)
  useEffect(() => {
    if (focusKey == null) return
    if (focusSeen.current === focusKey) return
    focusSeen.current = focusKey
    const map = mapRef.current
    const home = viewRef.current
    if (!map || !home) return
    map.getView().animate({
      center: fromLonLat([Number(home.longitude) || 0, Number(home.latitude) || 0]),
      zoom: Number(home.zoom) || 5,
      duration: 350,
    })
  }, [focusKey])

  return (
    <Box sx={{ position: 'absolute', inset: 0 }}>
      <Box
        ref={targetRef}
        className="situation-map"
        role="application"
        aria-label={label}
        sx={{ position: 'absolute', inset: 0, bgcolor: 'background.default' }}
      />
    </Box>
  )
}
