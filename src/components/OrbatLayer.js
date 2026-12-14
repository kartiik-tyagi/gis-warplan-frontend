import { useEffect, useState } from 'react'
import { useTheme } from '@mui/material/styles'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import Cluster from 'ol/source/Cluster'
import Translate from 'ol/interaction/Translate'
import { fromLonLat, toLonLat } from 'ol/proj'
import { Circle, Fill, Stroke, Style, Text } from 'ol/style'
import { ORBAT_TYPE_DRAG, useOrbatPicture } from '../features/orbat/useOrbatPicture'
import { locationPickedJustNow, useLocationPick } from '../shared/map/useLocationPick'
import { mapDrawingActive } from '../shared/map/mapDrawing'
import { CLUSTER_DISTANCE, CLUSTER_MIN_DISTANCE, cachedIcon, finite, iconKey, loadIcon, mapSymbol, membersOf, zoomUntilOneSeparates } from './orbatMarkers'

/** Draws the open ORBAT draft on the situation map. Nearby markers cluster as you zoom out. */
export function OrbatLayer({ map }) {
  const viewerTheme = useTheme()
  const iconTheme = useOrbatPicture((state) => state.iconTheme)
  const active = useOrbatPicture((state) => state.active)
  const nodes = useOrbatPicture((state) => state.nodes)
  const colour = useOrbatPicture((state) => state.colour)
  const placeTypeId = useOrbatPicture((state) => state.placeTypeId)
  const [iconsReady, setIconsReady] = useState(0)

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    const clusters = new Cluster({ distance: CLUSTER_DISTANCE, minDistance: CLUSTER_MIN_DISTANCE, source })
    const layer = new VectorLayer({ source: clusters, zIndex: 20 })
    const translate = new Translate({
      layers: [layer],
      filter: (feature) => membersOf(feature).length === 1 && useOrbatPicture.getState().editable,
    })
    const baseHandleDown = translate.handleDownEvent.bind(translate)
    translate.handleDownEvent = (event) => {
      if (event.originalEvent?.button !== 0) return false
      return baseHandleDown(event)
    }
    map.addLayer(layer)
    map.addInteraction(translate)

    let armed = false
    const onDown = (event) => {
      armed = event.button === 0
    }
    const onClick = (event) => {
      if (!armed) return
      armed = false
      if (useLocationPick.getState().armed || locationPickedJustNow()) return
      // Do not steal vertices / zoom while a measure or draw tool is sketching.
      if (mapDrawingActive(map)) return
      const hit = map.forEachFeatureAtPixel(event.pixel, (feature) => feature, { layerFilter: (item) => item === layer })
      const members = membersOf(hit)
      if (members.length > 1) {
        const zoom = zoomUntilOneSeparates(map.getView(), source.getFeatures(), members)
        if (zoom == null) return
        const view = map.getView()
        view.cancelAnimations()
        view.animate({ center: hit.getGeometry().getCoordinates(), zoom, duration: 280 })
        return
      }
      if (members.length === 1) {
        useOrbatPicture.getState().requestSelect(members[0].get('nodeId'))
        return
      }
      if (!useOrbatPicture.getState().editable || !useOrbatPicture.getState().placeTypeId) return
      const [longitude, latitude] = toLonLat(event.coordinate)
      useOrbatPicture.getState().requestPlace(longitude, latitude)
    }
    const onEnd = (event) => {
      if (!useOrbatPicture.getState().editable) return
      event.features.forEach((feature) => {
        const member = membersOf(feature)[0]
        if (!member) return
        const [longitude, latitude] = toLonLat(feature.getGeometry().getCoordinates())
        useOrbatPicture.getState().requestMove(member.get('nodeId'), longitude, latitude)
      })
    }
    const atEvent = (event) => {
      const pixel = map.getEventPixel(event)
      const hit = map.forEachFeatureAtPixel(pixel, (feature) => feature, { layerFilter: (item) => item === layer })
      return membersOf(hit).map((feature) => feature.get('nodeId')).filter(Boolean)
    }
    let moveFrame = 0
    const onMove = (event) => {
      if (event.dragging) return
      const clientX = event.originalEvent.clientX
      const clientY = event.originalEvent.clientY
      const original = event.originalEvent
      if (moveFrame) return
      moveFrame = requestAnimationFrame(() => {
        moveFrame = 0
        const nodeIds = atEvent(original)
        if (!nodeIds.length) {
          useOrbatPicture.getState().clearHover()
          return
        }
        useOrbatPicture.getState().showHover({ x: clientX, y: clientY, nodeIds })
      })
    }
    const onContext = (event) => {
      if (!useOrbatPicture.getState().active) return
      event.preventDefault()
    }
    const acceptsType = (event) => {
      const types = event.dataTransfer?.types ? [...event.dataTransfer.types] : []
      return types.includes(ORBAT_TYPE_DRAG) || types.includes('text/plain')
    }
    const onDragOver = (event) => {
      if (!useOrbatPicture.getState().editable || !acceptsType(event)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
    const droppedTypeId = (event) => {
      const typed = event.dataTransfer?.getData(ORBAT_TYPE_DRAG)
      if (typed) return typed
      const plain = event.dataTransfer?.getData('text/plain') || ''
      return plain.startsWith('orbat-type:') ? plain.slice('orbat-type:'.length) : ''
    }
    const onDrop = (event) => {
      if (!useOrbatPicture.getState().editable) return
      const typeId = droppedTypeId(event)
      if (!typeId) return
      event.preventDefault()
      const coordinate = map.getEventCoordinate(event)
      if (!coordinate) return
      const [longitude, latitude] = toLonLat(coordinate)
      useOrbatPicture.getState().requestDrop(typeId, longitude, latitude)
    }
    const onLeave = () => useOrbatPicture.getState().clearHover()
    const viewport = map.getViewport()
    map.getViewport().addEventListener('pointerdown', onDown)
    map.getViewport().addEventListener('pointerleave', onLeave)
    map.getViewport().addEventListener('contextmenu', onContext)
    viewport.addEventListener('dragover', onDragOver)
    viewport.addEventListener('drop', onDrop)
    map.on('singleclick', onClick)
    map.on('pointermove', onMove)
    translate.on('translateend', onEnd)
    layer.set('orbat', true)
    layer.set('orbatSource', source)

    return () => {
      if (moveFrame) cancelAnimationFrame(moveFrame)
      translate.un('translateend', onEnd)
      map.getViewport().removeEventListener('pointerdown', onDown)
      map.getViewport().removeEventListener('pointerleave', onLeave)
      map.getViewport().removeEventListener('contextmenu', onContext)
      viewport.removeEventListener('dragover', onDragOver)
      viewport.removeEventListener('drop', onDrop)
      map.un('pointermove', onMove)
      map.un('singleclick', onClick)
      map.removeInteraction(translate)
      map.removeLayer(layer)
    }
  }, [map])

  useEffect(() => {
    if (!map) return
    const layer = map.getLayers().getArray().find((item) => item.get('orbat'))
    if (!layer) return
    const source = layer.get('orbatSource')
    if (!source) return
    source.clear()
    if (!active) return
    const placed = nodes.filter((node) => finite(node.latitude) != null && finite(node.longitude) != null)
    const missing = []
    const seenIcons = new Set()
    placed.forEach((node) => {
      const theme = node.iconTheme || iconTheme
      if (!theme || !node.iconPath || cachedIcon(node.iconPath, theme)) return
      const key = iconKey(node.iconPath, theme)
      if (seenIcons.has(key)) return
      seenIcons.add(key)
      missing.push([node.iconPath, theme])
    })
    if (missing.length) {
      Promise.all(missing.map(([path, theme]) => loadIcon(path, theme))).then(() => setIconsReady((value) => value + 1))
    }
    const byId = new Map(placed.map((node) => [node.id, node]))
    placed.forEach((node) => {
      const feature = new Feature({ geometry: new Point(fromLonLat([finite(node.longitude), finite(node.latitude)])) })
      feature.set('nodeId', node.id)
      source.addFeature(feature)
    })
    const styles = new Map()
    layer.setStyle((feature) => {
      const members = membersOf(feature)
      if (members.length > 1) {
        const key = `c:${members.length}`
        let style = styles.get(key)
        if (!style) {
          style = new Style({
            image: new Circle({
              radius: 15,
              fill: new Fill({ color: viewerTheme.palette.primary.main }),
              stroke: new Stroke({ color: viewerTheme.palette.background.paper, width: 2 }),
            }),
            text: new Text({
              text: String(members.length),
              font: '600 12px Roboto',
              fill: new Fill({ color: viewerTheme.palette.primary.contrastText }),
            }),
          })
          styles.set(key, style)
        }
        return style
      }
      const node = byId.get(members[0]?.get('nodeId'))
      if (!node) return null
      const nodeTheme = node.iconTheme || iconTheme
      const nodeColour = node.colour || colour
      const symbol = nodeTheme && node.iconPath ? mapSymbol(cachedIcon(node.iconPath, nodeTheme)) : null
      const label = node.airAllotted
        ? `${node.short_name || node.name} · ${node.airAllotted}`
        : (node.short_name || node.name)
      const key = `n:${node.id}:${label}:${symbol ? 1 : 0}:${nodeColour}`
      let style = styles.get(key)
      if (!style) {
        style = new Style({
          image: symbol
            ? symbol.image
            : new Circle({ radius: 6, fill: new Fill({ color: nodeColour }), stroke: new Stroke({ color: viewerTheme.palette.background.paper, width: 2 }) }),
          text: new Text({
            text: label,
            offsetY: symbol ? symbol.offsetY : -12,
            font: '12px Roboto',
            fill: new Fill({ color: viewerTheme.palette.text.primary }),
            stroke: new Stroke({ color: viewerTheme.palette.background.paper, width: 3 }),
          }),
        })
        styles.set(key, style)
      }
      return style
    })
    map.getTargetElement().style.cursor = placeTypeId ? 'crosshair' : ''
  }, [map, active, nodes, colour, placeTypeId, iconsReady, iconTheme, viewerTheme])

  return null
}
