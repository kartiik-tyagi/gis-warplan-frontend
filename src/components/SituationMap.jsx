import { memo, useEffect, useRef } from 'react'
import OlMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import TileWMS from 'ol/source/TileWMS'
import XYZ from 'ol/source/XYZ'
import VectorSource from 'ol/source/Vector'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { Style, Stroke, Fill, Text, Circle as CircleStyle } from 'ol/style'
import Zoom from 'ol/control/Zoom'
import ScaleLine from 'ol/control/ScaleLine'
import { fromLonLat, toLonLat, get as getProjection, transformExtent } from 'ol/proj'
import { createXYZ } from 'ol/tilegrid'
import { Box } from '@mui/material'
import 'ol/ol.css'
import { useLocationPick } from '../shared/map/useLocationPick'
import { mapDrawingActive } from '../shared/map/mapDrawing'
import { composePaintJobs, footprintMarks } from '../shared/map/renderUnits'
import { sharedTileLoadFunction } from '../shared/map/engine/tileLoad'
import { loadIcon, mapSymbol } from './orbatMarkers'

const FRAME_BUDGET_MS = 8

let wmsTileGrid = null
function sharedTileGrid() {
  if (!wmsTileGrid) wmsTileGrid = createXYZ({ extent: getProjection('EPSG:3857').getExtent(), tileSize: 256 })
  return wmsTileGrid
}

function wmsParams(job) {
  const params = {
    LAYERS: job.layers,
    TILED: true,
    VERSION: '1.1.1',
    TRANSPARENT: Boolean(job.transparent),
  }
  if (job.cqlFilter) params.CQL_FILTER = job.cqlFilter
  if (job.viewParams) params.VIEWPARAMS = job.viewParams
  if (job.styleName) params.STYLES = job.styleName
  if (job.format) params.FORMAT = job.format
  return params
}

function wmtsTemplate(base, layerName, transparent, styleName, format) {
  if (!base) return ''
  if (base.includes('{z}')) return base.replaceAll('{layer}', encodeURIComponent(layerName))
  const root = String(base).replace(/\?+$/, '')
  const join = root.includes('?') ? '&' : '?'
  const imageFormat = format || (transparent === false ? 'image/jpeg' : 'image/png')
  const style = styleName ? encodeURIComponent(styleName) : ''
  return `${root}${join}SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${encodeURIComponent(layerName)}&STYLE=${style}&TILEMATRIXSET=EPSG:900913&TILEMATRIX=EPSG:900913:{z}&TILEROW={y}&TILECOL={x}&FORMAT=${encodeURIComponent(imageFormat)}`
}

function cachedStyle(job) {
  const chosen = String(job?.styleName || '').trim()
  if (!chosen) return true
  const fallback = String(job?.defaultStyle || '').trim()
  if (!fallback) return false
  return chosen === fallback || chosen.endsWith(`:${fallback}`) || fallback.endsWith(`:${chosen}`)
}

function useWmts(wmtsUrl, job) {
  if (!wmtsUrl || !job?.layers) return false
  if (job.wmtsAvailable === false) return false
  if (job.layers.includes(',') || job.cqlFilter || job.viewParams) return false
  if (!cachedStyle(job)) return false
  return true
}

function layerExtent(job) {
  const west = Number(job?.west)
  const south = Number(job?.south)
  const east = Number(job?.east)
  const north = Number(job?.north)
  if (![west, south, east, north].every(Number.isFinite) || west >= east || south >= north) return undefined
  return transformExtent([west, south, east, north], 'EPSG:4326', 'EPSG:3857')
}

function createTileSource(wmsUrl, wmtsUrl, job) {
  const tileWmts = job.wmtsUrl || wmtsUrl
  const tileWms = job.wmsUrl || wmsUrl
  if (useWmts(tileWmts, job)) {
    return new XYZ({
      url: wmtsTemplate(tileWmts, job.layers, job.transparent, job.styleName, job.format),
      tileGrid: sharedTileGrid(),
      transition: 0,
      cacheSize: 256,
      hidpi: false,
      tileLoadFunction: sharedTileLoadFunction,
      wrapX: true,
    })
  }
  if (!tileWms || !job?.layers) return null
  return new TileWMS({
    url: tileWms,
    params: wmsParams(job),
    serverType: 'geoserver',
    tileGrid: sharedTileGrid(),
    transition: 0,
    cacheSize: 256,
    hidpi: false,
    tileLoadFunction: sharedTileLoadFunction,
    wrapX: true,
  })
}

function createTileLayer(wmsUrl, wmtsUrl, job) {
  const source = createTileSource(wmsUrl, wmtsUrl, job)
  if (!source) return null
  const layer = new TileLayer({
    source,
    preload: 0,
    visible: job.visible !== false,
    opacity: job.opacity ?? 1,
    zIndex: job.zIndex ?? -1,
    extent: layerExtent(job),
    updateWhileAnimating: true,
    updateWhileInteracting: true,
  })
  layer.set('filterId', job.id)
  layer.set('wmsLayers', job.layers)
  layer.set('transparent', Boolean(job.transparent))
  layer.set('base', Boolean(job.base))
  layer.set('cqlFilter', job.cqlFilter || '')
  layer.set('viewParams', job.viewParams || '')
  layer.set('wmts', useWmts(job.wmtsUrl || wmtsUrl, job))
  layer.set('styleName', job.styleName || '')
  layer.set('serviceUrl', (job.wmtsUrl || wmtsUrl || '') + '|' + (job.wmsUrl || wmsUrl || ''))
  return layer
}

function indexTileLayers(map) {
  const index = new Map()
  map.getLayers().forEach((layer) => {
    const id = layer.get('filterId')
    if (id) index.set(id, layer)
  })
  return index
}

function catalogIds(filters) {
  const ids = new Set()
  for (const filter of filters || []) {
    if (filter?.members?.length) {
      for (const member of filter.members) ids.add(`layer:${member.id}`)
    } else if (filter?.id) {
      ids.add(`layer:${filter.id}`)
    }
  }
  return ids
}

function scheduleLayerSync(map, wmsUrl, wmtsUrl, jobs, filters) {
  let cancelled = false
  const wanted = jobs || []
  const wantedIds = new Set(wanted.map((item) => item.id))
  const known = catalogIds(filters)
  const index = indexTileLayers(map)
  index.forEach((layer, id) => {
    if (!known.has(id)) {
      map.removeLayer(layer)
      index.delete(id)
      return
    }
    if (!wantedIds.has(id)) {
      layer.setVisible(false)
    }
  })
  let cursor = 0
  const step = () => {
    if (cancelled) return
    const started = performance.now()
    while (cursor < wanted.length && performance.now() - started < FRAME_BUDGET_MS) {
      const job = wanted[cursor]
      cursor += 1
      const current = index.get(job.id)
      if (!current) {
        const created = createTileLayer(wmsUrl, wmtsUrl, job)
        if (created) {
          map.addLayer(created)
          index.set(job.id, created)
        }
        continue
      }
      const source = current.getSource()
      const same = current.get('wmsLayers') === job.layers
        && Boolean(current.get('transparent')) === Boolean(job.transparent)
        && (current.get('cqlFilter') || '') === (job.cqlFilter || '')
        && (current.get('viewParams') || '') === (job.viewParams || '')
        && (current.get('styleName') || '') === (job.styleName || '')
        && (current.get('serviceUrl') || '') === ((job.wmtsUrl || wmtsUrl || '') + '|' + (job.wmsUrl || wmsUrl || ''))
      const wantWmts = useWmts(job.wmtsUrl || wmtsUrl, job)
      const haveWmts = Boolean(current.get('wmts'))
      if (wantWmts !== haveWmts) {
        const next = createTileSource(wmsUrl, wmtsUrl, job)
        if (next) current.setSource(next)
        current.set('wmts', wantWmts)
      } else if (!same && source?.updateParams) {
        source.updateParams(wmsParams(job))
      } else if (!same) {
        const next = createTileSource(wmsUrl, wmtsUrl, job)
        if (next) current.setSource(next)
      }
      current.set('wmsLayers', job.layers)
      current.set('transparent', Boolean(job.transparent))
      current.set('cqlFilter', job.cqlFilter || '')
      current.set('viewParams', job.viewParams || '')
      current.set('styleName', job.styleName || '')
      current.set('serviceUrl', (job.wmtsUrl || wmtsUrl || '') + '|' + (job.wmsUrl || wmsUrl || ''))
      current.setVisible(job.visible !== false)
      current.setExtent(layerExtent(job))
      current.setOpacity(job.opacity ?? 1)
      if (current.getZIndex() !== (job.zIndex ?? -1)) current.setZIndex(job.zIndex ?? -1)
    }
    if (cursor < wanted.length) requestAnimationFrame(step)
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
  const half = symbol ? (symbol.height ?? Math.abs(symbol.offsetY) * 2 - 12) / 2 : 5
  return new Style({
    image: symbol?.image || dot,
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

function markSignature(mark, iconRecords) {
  const iconReady = mark.icon && iconRecords.has(mark.icon) ? 1 : 0
  const places = (mark.places || []).map(placeKey).join(';')
  return `${places}|${mark.icon || ''}|${iconReady}|${mark.label}|${mark.minZoom ?? ''}`
}

function footprintAt(map, pixel) {
  let found = null
  map.forEachFeatureAtPixel(pixel, (feature, layer) => {
    found = layer?.get('role') === 'footprint' && feature.get('markPoint') ? feature : null
    return true
  }, { hitTolerance: 4, layerFilter: (layer) => layer.get('role') === 'footprint' })
  return found
}


function paintMarks(source, marks, iconRecords) {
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
    if (mark && features[0]?.get('signature') === markSignature(mark, iconRecords)) return
    features.forEach((feature) => source.removeFeature(feature))
    delete existing[id]
  })
  Object.keys(wanted).forEach((id) => {
    if (existing[id]) return
    const mark = wanted[id]
    const places = mark.places || []
    if (!places.length) return
    const signature = markSignature(mark, iconRecords)
    const showLabel = places.length === 1
    places.forEach((place) => {
      const point = new Feature({ geometry: new Point(fromLonLat([place.lon, place.lat])) })
      point.set('markId', mark.id)
      point.set('markPoint', true)
      point.set('signature', signature)
      point.set('extent', [place.west, place.south, place.east, place.north])
      point.set('minZoom', mark.minZoom)
      point.set('mark', mark)
      point.set('showLabel', showLabel)
      source.addFeature(point)
    })
  })
}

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

function roundedZoom(map) {
  const zoom = map.getView().getZoom()
  if (zoom == null) return null
  return Math.round(zoom * 10) / 10
}

function SituationMap({
  view,
  serviceUrl,
  tileUrl,
  filters,
  layers: layersProp,
  marks: marksProp,
  sideContext,
  resetToken,
  onPointer,
  onZoom,
  onView,
  onMap,
  focusKey = null,
  showControls = true,
  label = 'Situation map',
}) {
  const targetRef = useRef(null)
  const mapRef = useRef(null)
  const viewRef = useRef(view)
  const filtersRef = useRef(filters)
  const layersPropRef = useRef(layersProp)
  const marksPropRef = useRef(marksProp)
  const sideRef = useRef(sideContext)
  const wmsRef = useRef(serviceUrl)
  const wmtsRef = useRef(tileUrl)
  const footprintSource = useRef(null)
  const iconRecords = useRef(new globalThis.Map())
  const onPointerRef = useRef(onPointer)
  const onZoomRef = useRef(onZoom)
  const onViewRef = useRef(onView)
  const onMapRef = useRef(onMap)
  const skipReset = useRef(true)
  const cancelSync = useRef(null)
  const lastJobKey = useRef('')
  viewRef.current = view
  filtersRef.current = filters
  layersPropRef.current = layersProp
  marksPropRef.current = marksProp
  sideRef.current = sideContext
  wmsRef.current = serviceUrl
  wmtsRef.current = tileUrl

  const catalogKey = (filters || []).map((filter) => {
    const members = (filter.members || []).map((member) => `${member.id}:${member.visible ? 1 : 0}:${member.opacity ?? 1}:${member.layers}:${member.cqlFilter || member.cqlTemplate || ''}:${member.viewParams || ''}:${member.sideIds || ''}:${member.styleName || ''}:${member.wmsUrl || ''}:${member.wmtsUrl || ''}`).join(',')
    return `${filter.id}:${filter.visible ? 1 : 0}:${filter.opacity ?? 1}:${filter.renderMode || ''}:${filter.styleName || ''}:${filter.wmsUrl || ''}:${filter.wmtsUrl || ''}:${members}`
  }).join('|')
  const sideKey = `${sideContext?.sideId ?? ''}:${sideContext?.sideCode ?? ''}`

  useEffect(() => {
    onPointerRef.current = onPointer
    onZoomRef.current = onZoom
    onViewRef.current = onView
    onMapRef.current = onMap
  })

  const applyPicture = (map) => {
    const zoom = roundedZoom(map)
    const jobs = layersPropRef.current?.length
      ? layersPropRef.current
      : composePaintJobs(filtersRef.current, zoom, sideRef.current)
    const key = jobs.map((job) => `${job.id}:${job.layers}:${job.opacity}:${job.cqlFilter || ''}:${job.viewParams || ''}:${job.zIndex}:${job.styleName || ''}:${job.wmsUrl || ''}:${job.wmtsUrl || ''}:${job.west ?? ''}:${job.visible !== false}`).join('|')
    if (key !== lastJobKey.current) {
      lastJobKey.current = key
      cancelSync.current?.()
      cancelSync.current = scheduleLayerSync(map, wmsRef.current, wmtsRef.current, jobs, filtersRef.current)
    }
    const marks = marksPropRef.current || footprintMarks(filtersRef.current, zoom)
    const source = footprintSource.current
    if (!source) return
    const pending = [...new Set((marks || []).map((mark) => mark.icon).filter(Boolean))]
      .filter((path) => !iconRecords.current.has(path))
    if (pending.length) {
      Promise.all(pending.map((path) => loadIcon(path, null).then((record) => {
        if (record?.url) iconRecords.current.set(path, record)
      }))).then(() => {
        if (footprintSource.current) paintMarks(footprintSource.current, footprintMarks(filtersRef.current, roundedZoom(map)), iconRecords.current)
      })
    }
    paintMarks(source, marks, iconRecords.current)
  }

  useEffect(() => {
    const home = viewRef.current || {}
    const footprints = new VectorSource()
    footprintSource.current = footprints
    const footprintLayer = new VectorLayer({
      source: footprints,
      declutter: true,
      updateWhileAnimating: false,
      updateWhileInteracting: false,
      style: (feature, resolution) => {
        const mark = feature.get('mark')
        if (!mark) return null
        const record = mark.icon ? iconRecords.current.get(mark.icon) : null
        const symbol = mapSymbol(record, resolution)
        return pointStyle(mark, symbol, feature.get('showLabel'))
      },
    })
    footprintLayer.set('role', 'footprint')
    footprintLayer.setZIndex(1)
    const map = new OlMap({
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
      loadTilesWhileAnimating: true,
      loadTilesWhileInteracting: true,
      pixelRatio: 1,
    })
    mapRef.current = map
    onMapRef.current?.(map)

    let pointerFrame = 0
    let pendingCoordinate = null
    let pendingPixel = null
    let pointing = false
    map.on('pointermove', (event) => {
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
      if (mapDrawingActive(map)) return
      const mark = footprintAt(map, event.pixel)
      if (mark) zoomToFootprint(map, mark)
    })

    const publishView = () => {
      const mapView = map.getView()
      const zoom = roundedZoom(map)
      const resolution = mapView.getResolution() ?? null
      onViewRef.current?.({ zoom, resolution })
      if (zoom != null) onZoomRef.current?.(zoom)
    }
    map.on('moveend', () => {
      applyPicture(map)
      publishView()
    })
    applyPicture(map)
    publishView()

    const observer = new ResizeObserver(() => map.updateSize())
    if (targetRef.current) observer.observe(targetRef.current)

    const onHidden = () => {
      if (document.visibilityState === 'visible') applyPicture(map)
    }
    document.addEventListener('visibilitychange', onHidden)

    return () => {
      if (pointerFrame) cancelAnimationFrame(pointerFrame)
      cancelSync.current?.()
      document.removeEventListener('visibilitychange', onHidden)
      observer.disconnect()
      onMapRef.current?.(null)
      map.setTarget(null)
      mapRef.current = null
      footprintSource.current = null
    }
  }, [serviceUrl, tileUrl, showControls])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    lastJobKey.current = ''
    applyPicture(map)
  }, [catalogKey, sideKey, serviceUrl, tileUrl])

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

export default memo(SituationMap)
