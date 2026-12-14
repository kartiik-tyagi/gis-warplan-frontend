import { useEffect, useRef } from 'react'
import GeoJSON from 'ol/format/GeoJSON'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { Fill, Stroke, Style } from 'ol/style'
import { useDirectoryStore } from '../../features/directory/useDirectoryStore'

const format = new GeoJSON()
const projection = { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }

function withAlpha(hex, opacity) {
  const value = Math.round(Math.min(1, Math.max(0, Number(opacity) || 0)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${value}`
}

const draftStyle = new Style({
  stroke: new Stroke({ color: '#ed6c02', width: 2.5, lineDash: [8, 5] }),
  fill: new Fill({ color: withAlpha('#ed6c02', 0.2) }),
})

/**
 * Shows the in-progress air area on the map while the form is open.
 * Independent of Draw so the shape survives sketch teardown after finish.
 */
export function AirDraftLayer({ map }) {
  const airDraft = useDirectoryStore((state) => state.airDraft)
  const sourceRef = useRef(null)

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    sourceRef.current = source
    const layer = new VectorLayer({
      source,
      zIndex: 39,
      style: draftStyle,
    })
    map.addLayer(layer)
    return () => {
      map.removeLayer(layer)
      sourceRef.current = null
    }
  }, [map])

  useEffect(() => {
    const source = sourceRef.current
    if (!source) return
    source.clear()
    if (!airDraft?.geometry) return
    try {
      const feature = format.readFeature(
        { type: 'Feature', geometry: airDraft.geometry, properties: {} },
        projection,
      )
      source.addFeature(feature)
    } catch {
      // ignore invalid draft geometry
    }
  }, [airDraft])

  return null
}
