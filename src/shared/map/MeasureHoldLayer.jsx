import { useEffect, useRef } from 'react'
import Feature from 'ol/Feature'
import LineString from 'ol/geom/LineString'
import Point from 'ol/geom/Point'
import Polygon from 'ol/geom/Polygon'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style'
import { useDirectoryStore } from '../../features/directory/useDirectoryStore'

function withAlpha(hex, opacity) {
  const value = Math.round(Math.min(1, Math.max(0, Number(opacity) || 0)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${value}`
}

function geometryFromHold(hold) {
  if (!hold?.type || !hold.coordinates) return null
  if (hold.type === 'LineString') return new LineString(hold.coordinates)
  if (hold.type === 'Polygon') return new Polygon(hold.coordinates)
  return null
}

function vertexCoordinates(geometry) {
  if (!geometry) return []
  const type = geometry.getType()
  if (type === 'LineString') return geometry.getCoordinates() || []
  if (type === 'Polygon') {
    let points = (geometry.getCoordinates()[0] || []).slice()
    if (points.length > 1) {
      const first = points[0]
      const last = points[points.length - 1]
      if (first[0] === last[0] && first[1] === last[1]) points = points.slice(0, -1)
    }
    return points
  }
  return []
}

function stylesForHold(feature) {
  const geometry = feature.getGeometry()
  if (!geometry) return []
  const stroke = '#1976d2'
  const halo = '#ffffff'
  const styles = [
    new Style({
      stroke: new Stroke({ color: stroke, width: 2.5, lineDash: [6, 4] }),
      fill: new Fill({ color: withAlpha(stroke, 0.18) }),
      text: feature.get('measureLabel')
        ? new Text({
            text: feature.get('measureLabel'),
            font: '700 13px Roboto, sans-serif',
            fill: new Fill({ color: halo }),
            stroke: new Stroke({ color: '#0d47a1', width: 3.5 }),
            overflow: true,
          })
        : undefined,
    }),
  ]
  vertexCoordinates(geometry).forEach((coordinate) => {
    styles.push(
      new Style({
        geometry: new Point(coordinate),
        image: new CircleStyle({
          radius: 5,
          fill: new Fill({ color: stroke }),
          stroke: new Stroke({ color: halo, width: 2 }),
        }),
      }),
    )
  })
  return styles
}

/**
 * Keeps the finished measure line/area on the map for the configured time.
 * Independent of the Draw interaction so double-click finish cannot wipe it.
 */
export function MeasureHoldLayer({ map }) {
  const hold = useDirectoryStore((state) => state.measureHold)
  const clearMeasureHold = useDirectoryStore((state) => state.clearMeasureHold)
  const sourceRef = useRef(null)
  const timerRef = useRef(null)

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    sourceRef.current = source
    const layer = new VectorLayer({
      source,
      zIndex: 40,
      style: (feature) => stylesForHold(feature),
    })
    map.addLayer(layer)
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      map.removeLayer(layer)
      sourceRef.current = null
    }
  }, [map])

  useEffect(() => {
    const source = sourceRef.current
    if (!source) return undefined

    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    source.clear()

    if (!hold) return undefined

    const geometry = geometryFromHold(hold)
    if (!geometry) return undefined
    const feature = new Feature({ geometry })
    feature.set('measureLabel', hold.label || '')
    source.addFeature(feature)

    const durationSec = Number(hold.durationSec)
    if (Number.isFinite(durationSec) && durationSec > 0) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        clearMeasureHold()
      }, durationSec * 1000)
    }

    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [hold, clearMeasureHold])

  return null
}
