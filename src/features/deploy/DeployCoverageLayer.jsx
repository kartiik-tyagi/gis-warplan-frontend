import { useEffect, useRef } from 'react'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import Polygon from 'ol/geom/Polygon'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { fromLonLat } from 'ol/proj'
import { Fill, Stroke, Style, Circle as CircleStyle } from 'ol/style'
import { useSessionStore } from '../session/useSessionStore'
import { isAdministrator, primarySideId } from '../../shared/auth/sessionScope'
import { useDeployPreviewStore } from './useDeployPreviewStore'

const RING_STYLE = {
  maxRange: { stroke: 'rgba(21, 101, 192, 0.95)', fill: 'rgba(21, 101, 192, 0.14)' },
  detection: { stroke: 'rgba(46, 125, 50, 0.95)', fill: 'rgba(46, 125, 50, 0.10)' },
  engage: { stroke: 'rgba(239, 108, 0, 0.95)', fill: 'rgba(239, 108, 0, 0.12)' },
  kill: { stroke: 'rgba(198, 40, 40, 0.95)', fill: 'rgba(198, 40, 40, 0.16)' },
}

function styleFor(ringId, kind) {
  const paint = RING_STYLE[ringId] || RING_STYLE.maxRange
  if (kind === 'site') {
    return new Style({
      image: new CircleStyle({
        radius: 6,
        fill: new Fill({ color: paint.stroke }),
        stroke: new Stroke({ color: '#ffffff', width: 1.5 }),
      }),
    })
  }
  return new Style({
    stroke: new Stroke({ color: paint.stroke, width: 2 }),
    fill: new Fill({ color: paint.fill }),
  })
}

function visibleSites(sites, session) {
  if (!session) return []
  if (isAdministrator(session)) return sites
  const sideId = primarySideId(session)
  if (!sideId) return []
  return sites.filter((site) => String(site.sideId) === String(sideId))
}

export function DeployCoverageLayer({ map }) {
  const sites = useDeployPreviewStore((state) => state.sites)
  const session = useSessionStore((state) => state.session)
  const sourceRef = useRef(null)

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    sourceRef.current = source
    const layer = new VectorLayer({
      source,
      zIndex: 38,
      style: (feature) => styleFor(feature.get('ringId'), feature.get('kind')),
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
    visibleSites(sites, session).forEach((site) => {
      const marker = new Feature({
        geometry: new Point(fromLonLat([Number(site.longitude), Number(site.latitude)])),
      })
      marker.set('kind', 'site')
      marker.set('ringId', site.kind === 'sagw' ? 'kill' : 'maxRange')
      source.addFeature(marker)
      ;(site.rings || []).forEach((ring) => {
        const coordinates = (ring.polygon || []).map((point) => fromLonLat([Number(point.lon), Number(point.lat)]))
        if (coordinates.length < 4) return
        const feature = new Feature({ geometry: new Polygon([coordinates]) })
        feature.set('kind', 'ring')
        feature.set('ringId', ring.id)
        source.addFeature(feature)
      })
    })
  }, [sites, session])

  return null
}
