import { useEffect, useRef } from 'react'
import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import TileWMS from 'ol/source/TileWMS'
import VectorSource from 'ol/source/Vector'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { Style, Stroke, Fill, Text, Circle as CircleStyle } from 'ol/style'
import Zoom from 'ol/control/Zoom'
import ScaleLine from 'ol/control/ScaleLine'
import { fromLonLat, toLonLat, get as getProjection } from 'ol/proj'
import { createXYZ } from 'ol/tilegrid'
import { Box } from '@mui/material'
import 'ol/ol.css'
import { useLocationPick } from '../shared/map/useLocationPick'
import { loadIcon, mapSymbol } from './orbatMarkers'

const FRAME_BUDGET_MS = 8

/**
 * Every catalog layer is its own WMS source, so a full screen at 256 px means hundreds of
 * requests. 512 px tiles cut that about four times at the same sharpness.
 */
let wmsTileGrid = null
function sharedTileGrid() {
  if (!wmsTileGrid) wmsTileGrid = createXYZ({ extent: getProjection('EPSG:3857').getExtent(), tileSize: 512 })
  return wmsTileGrid
}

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
      tileGrid: sharedTileGrid(),
      transition: 0,
      cacheSize: 64,
      hidpi: false,
    }),
    preload: 0,
    visible: filter.visible !== false,
    opacity: filter.opacity ?? 1,
    zIndex: filter.zIndex ?? -1,
  })
  layer.set('filterId', filter.id)
  layer.set('wmsLayers', filter.layers)
  layer.set('transparent', Boolean(filter.transparent))
  layer.set('base', Boolean(filter.base))
  return layer
}

/**
 * Add or refresh tile layers a few at a time so one click cannot hold the UI thread.
 * Stacking comes from each layer's zIndex, so the order layers are added in does not matter.
 * Returns a cancel function. Tile downloads themselves stay on the browser network stack.
 */
function scheduleLayerSync(map, serviceUrl, layers) {
  let cancelled = false
  const wanted = layers || []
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
        if (created) map.addLayer(created)
      } else {
        current.setVisible(filter.visible !== false)
        current.setOpacity(filter.opacity ?? 1)
        if (current.getZIndex() !== (filter.zIndex ?? -1)) current.setZIndex(filter.zIndex ?? -1)
      }
    }
    if (index < wanted.length) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
  return () => {
    cancelled = true
  }
}

const FOOTPRINT_LINE = 'rgba(21, 101, 192, 0.95)'

const dot = new CircleStyle({
  radius: 5,
  fill: new Fill({ color: FOOTPRINT_LINE }),
  stroke: new Stroke({ color: '#fff', width: 1.5 }),
})

function markText(mark) {
  return mark.minZoom != null ? `${mark.label} · zoom ${mark.minZoom}+` : mark.label
}

function placeKey(place) {
  return `${place.lon},${place.lat},${place.west},${place.south},${place.east},${place.north}`
}

function pointStyle(mark, symbol, showLabel) {
  const half = symbol ? symbol.height / 2 : 5
  return new Style({
    image: symbol ? symbol.image : dot,
    text: showLabel
      ? new Text({
        text: markText(mark),
        font: '600 11px Roboto, system-ui, sans-serif',
        offsetY: half + 10,
        fill: new Fill({ color: '#0b2545' }),
        stroke: new Stroke({ color: 'rgba(255, 255, 255, 0.95)', width: 3 }),
      })
      : undefined,
  })
}

function markSignature(mark, iconStyles) {
  const iconReady = mark.icon && iconStyles.has(mark.icon) ? 1 : 0
  const places = (mark.places || []).map(placeKey).join(';')
  return `${places}|${mark.icon || ''}|${iconReady}|${mark.label}|${mark.minZoom ?? ''}`
}

/** Topmost feature at the pixel, if it is a footprint marker (the icon or dot, not the box). */
function footprintAt(map, pixel) {
  let found = null
  map.forEachFeatureAtPixel(pixel, (feature, layer) => {
    found = layer?.get('role') === 'footprint' && feature.get('markPoint') ? feature : null
    return true
  }, { hitTolerance: 4 })
  return found
}

function drawingInProgress(map) {
  return map.getInteractions().getArray().some((interaction) => interaction.getActive() && typeof interaction.finishDrawing === 'function')
}

/** Add, update, or remove footprint marks. Unchanged marks stay on the map. */
function paintMarks(source, marks, iconStyles) {
  const wanted = {}
  for (const mark of marks || []) wanted[mark.id] = mark
  const existing = {}
  source.getFeatures().forEach((feature) => {
    const id = feature.get('markId')
    if (!id) return
    if (!existing[id]) existing[id] = []
    existing[id].push(feature)
  })
  Object.keys(existing).forEach((id) => {
    const mark = wanted[id]
    const features = existing[id]
    if (mark && features[0]?.get('signature') === markSignature(mark, iconStyles)) return
    features.forEach((feature) => source.removeFeature(feature))
    delete existing[id]
  })
  Object.keys(wanted).forEach((id) => {
    if (existing[id]) return
    const mark = wanted[id]
    const places = mark.places || []
    if (!places.length) return
    const signature = markSignature(mark, iconStyles)
    const symbol = mark.icon ? iconStyles.get(mark.icon) : null
    const showLabel = places.length === 1
    places.forEach((place) => {
      const point = new Feature({ geometry: new Point(fromLonLat([place.lon, place.lat])) })
      point.set('markId', mark.id)
      point.set('markPoint', true)
      point.set('signature', signature)
      point.set('extent', [place.west, place.south, place.east, place.north])
      point.set('minZoom', mark.minZoom)
      point.setStyle(pointStyle(mark, symbol, showLabel))
      source.addFeature(point)
    })
  })
}

/** Fly to that place, close enough that the layer itself draws. */
function zoomToFootprint(map, feature) {
  const [west, south, east, north] = feature.get('extent') || []
  const minZoom = feature.get('minZoom')
  const view = map.getView()
  const pad = 0.02
  const left = Number.isFinite(west) ? west : 0
  const bottom = Number.isFinite(south) ? south : 0
  const right = Number.isFinite(east) ? east : 0
  const top = Number.isFinite(north) ? north : 0
  const spanLon = Math.max(right - left, pad)
  const spanLat = Math.max(top - bottom, pad)
  const extent = [
    ...fromLonLat([left - spanLon * 0.2, bottom - spanLat * 0.2]),
    ...fromLonLat([right + spanLon * 0.2, top + spanLat * 0.2]),
  ]
  const fitted = view.getZoomForResolution(view.getResolutionForExtent(extent, map.getSize()))
  const zoom = Math.max(Number.isFinite(fitted) ? fitted : 0, Number.isFinite(minZoom) ? minZoom + 0.01 : 0)
  view.cancelAnimations()
  view.animate({ center: fromLonLat([(left + right) / 2, (bottom + top) / 2]), zoom, duration: 450 })
}

export default function SituationMap({ view, serviceUrl, layers, marks, resetToken, onPointer, onZoom, onView, onMap, focusKey = null, showControls = true, label = 'Situation map' }) {
  const targetRef = useRef(null)
  const mapRef = useRef(null)
  const viewRef = useRef(view)
  const layersRef = useRef(layers)
  const marksRef = useRef(marks)
  const serviceRef = useRef(serviceUrl)
  const footprintSource = useRef(null)
  const iconStyles = useRef(new globalThis.Map())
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
    .map((layer) => `${layer.id}:${layer.layers}:${layer.transparent ? 1 : 0}:${layer.base ? 1 : 0}:${layer.zIndex ?? -1}`)
    .join('|')
  const visibilityKey = (layers || []).map((layer) => `${layer.id}:${layer.visible ? 1 : 0}:${layer.opacity ?? 1}`).join('|')
  const markKey = (marks || []).map((mark) => `${mark.id}:${(mark.places || []).map(placeKey).join(';')}:${mark.icon || ''}:${mark.label}:${mark.minZoom ?? ''}`).join('|')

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
      declutter: true,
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
      maxTilesLoading: 16,
    })
    mapRef.current = map
    onMapRef.current?.(map)

    let pointerFrame = 0
    let pendingCoordinate = null
    let pendingPixel = null
    let pointing = false
    map.on('pointermove', (event) => {
      if (event.dragging) return
      pendingCoordinate = event.coordinate
      pendingPixel = event.pixel
      if (pointerFrame) return
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0
        if (!pendingCoordinate) return
        const [longitude, latitude] = toLonLat(pendingCoordinate)
        pendingCoordinate = null
        onPointerRef.current?.({ latitude, longitude })
        const element = map.getTargetElement()
        if (!element || !pendingPixel) return
        const over = Boolean(footprintAt(map, pendingPixel)) && !useLocationPick.getState().armed
        if (over && !pointing && !element.style.cursor) {
          element.style.cursor = 'pointer'
          pointing = true
        } else if (!over && pointing) {
          if (element.style.cursor === 'pointer') element.style.cursor = ''
          pointing = false
        }
      })
    })
    map.on('singleclick', (event) => {
      const [longitude, latitude] = toLonLat(event.coordinate)
      if (useLocationPick.getState().offer(latitude, longitude)) return
      if (drawingInProgress(map)) return
      const mark = footprintAt(map, event.pixel)
      if (mark) zoomToFootprint(map, mark)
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
      if (symbol?.image) iconStyles.current.set(path, { image: symbol.image, height: Math.abs(symbol.offsetY) * 2 - 12 })
    }))).finally(() => {
      if (live && footprintSource.current) paintMarks(footprintSource.current, marksRef.current, iconStyles.current)
    })
    paintMarks(source, marksRef.current, iconStyles.current)
    return () => {
      live = false
    }
  }, [markKey])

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
