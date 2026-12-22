import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Typography } from '@mui/material'
import { MapWorkbench } from '../../components/MapWorkbench'
import { AirDraftLayer } from '../map/AirDraftLayer'
import { MeasureHoldLayer } from '../map/MeasureHoldLayer'
import SituationMap from '../../components/SituationMap'
import { OrbatLayer } from '../../components/OrbatLayer'
import { SituationLayer } from '../../components/SituationLayer.jsx'
import { useDirectoryStore } from '../../features/directory/useDirectoryStore'
import { useSituation } from '../../features/situation/useSituation'
import { useSessionStore } from '../../features/session/useSessionStore'
import { PolygonDrawBridge } from '../../features/vulnerability/PolygonDrawBridge'
import { VulnerabilityLayer } from '../../features/vulnerability/VulnerabilityLayer'
import { DeployCoverageLayer } from '../../features/deploy/DeployCoverageLayer'
import { LandDeployLayer } from '../../features/land/LandDeployLayer'
import { get } from '../api/http'
import { useLocationPick } from '../map/useLocationPick'
import { usePolygonDraw } from '../map/usePolygonDraw'
import { filterCatalogBySide } from '../map/renderUnits'
import { useFeatureInfo } from '../map/useFeatureInfo'

function formatCoordinate(value, positive, negative) {
  const number = Number(value)
  return `${Math.abs(number).toFixed(4)}° ${number < 0 ? negative : positive}`
}

export function layersWithOpacity(session, directory) {
  if (!session) return []
  return (session.filters || []).map((filter) => {
    const isGroup = filter.kind === 'group' || String(filter.id || '').startsWith('group:')
    if (isGroup) {
      return {
        ...filter,
        kind: 'group',
        opacity: directory?.opacity?.[filter.id] ?? filter.opacity ?? 1,
        members: (filter.members || []).map((member) => ({
          ...member,
          opacity: directory?.opacity?.[member.id] ?? member.opacity ?? 1,
        })),
      }
    }
    return {
      ...filter,
      opacity: directory?.opacity?.[filter.id] ?? filter.opacity ?? 1,
    }
  })
}

export function pictureService(session, directory) {
  if (!session) return ''
  return directory?.settings?.geoserverUrl || session.mapService || ''
}

export function pictureTileUrl(session, directory) {
  if (!session) return ''
  return directory?.settings?.geoserverTileUrl || session.mapTileUrl || ''
}

function MapReadout({ bind, overlay }) {
  const [pointer, setPointer] = useState(null)
  const [zoom, setZoom] = useState(null)
  useEffect(() => {
    bind?.({ setPointer, setZoom })
    return () => bind?.(null)
  }, [bind])
  const coordinates = pointer
    ? `${formatCoordinate(pointer.latitude, 'N', 'S')}, ${formatCoordinate(pointer.longitude, 'E', 'W')}`
    : 'Move the pointer over the map'
  if (overlay) {
    return (
      <Box
        sx={{
          position: 'absolute',
          left: 12,
          bottom: 36,
          zIndex: 2,
          px: 1,
          py: 0.5,
          bgcolor: 'background.paper',
          border: 1,
          borderColor: 'divider',
          maxWidth: 'calc(100% - 72px)',
        }}
      >
        <Typography variant="caption" noWrap>
          {coordinates} · zoom {zoom ?? '—'}
        </Typography>
      </Box>
    )
  }
  return (
    <Box
      sx={{
        height: 32,
        px: 1.5,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        borderTop: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      <Typography variant="caption" noWrap>
        {coordinates}
      </Typography>
      <Typography variant="caption" noWrap>
        EPSG:3857 · zoom {zoom ?? '—'}
      </Typography>
    </Box>
  )
}

export function MapStage({ readout = 'bar', onReadout }) {
  const session = useSessionStore((state) => state.session)
  const filters = useSessionStore((state) => state.session?.filters)
  const resetToken = useSessionStore((state) => state.resetToken)
  const directory = useDirectoryStore((state) => state.data)
  const measure = useDirectoryStore((state) => state.measure)
  const pointerRef = useRef(null)
  const [pointer, setPointer] = useState(null)
  const zoomRef = useRef(session?.mapView?.zoom ?? null)
  const readoutBind = useRef(null)
  const [map, setMap] = useState(null)
  const onReadoutRef = useRef(onReadout)
  onReadoutRef.current = onReadout
  const situationRevision = useSituation((state) => state.revision)
  const userId = session?.me?.userId
  const playingOrbatId = session?.me?.playingOrbatId
  const canWork = session?.me?.canWork
  const picking = useLocationPick((state) => state.armed)
  const drawingArea = usePolygonDraw((state) => state.armed)
  const mapArmed = picking || drawingArea
  const sideId = session?.me?.homeSideId ?? session?.me?.administeredSideId ?? null
  const sideContext = sideId == null ? null : { sideId }

  useEffect(() => {
    const element = map?.getTargetElement?.()
    if (!element) return undefined
    const previous = element.style.cursor
    if (mapArmed) element.style.cursor = 'crosshair'
    const frame = requestAnimationFrame(() => map.updateSize())
    return () => {
      cancelAnimationFrame(frame)
      element.style.cursor = previous
    }
  }, [map, mapArmed])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      useLocationPick.getState().disarm()
      usePolygonDraw.getState().disarm()
      useDirectoryStore.getState().setTool('select')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!session) return undefined
    let live = true
    let last = 0
    const pull = (force) => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (!force && now - last < 1500) return
      last = now
      get('/situation')
        .then((picture) => { if (live) useSituation.getState().setPicture(picture) })
        .catch(() => { if (live) useSituation.getState().setPicture(null) })
    }
    pull(true)
    const onVisible = () => {
      if (document.visibilityState === 'hidden') return
      pull(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [session, userId, playingOrbatId, canWork, situationRevision])

  const publishReadout = (nextPointer, nextZoom, resolution) => {
    if (nextPointer) pointerRef.current = nextPointer
    if (nextZoom != null) zoomRef.current = nextZoom
    const current = pointerRef.current
    onReadoutRef.current?.({
      latitude: current?.latitude ?? null,
      longitude: current?.longitude ?? null,
      zoom: zoomRef.current,
      resolution: resolution ?? null,
      dataCrs: session?.mapView?.dataCrs || 'EPSG:4326',
      viewCrs: session?.mapView?.viewCrs || 'EPSG:3857',
      height: null,
    })
  }

  const painted = useMemo(
    () => filterCatalogBySide(layersWithOpacity({ ...session, filters: filters || session?.filters }, directory), sideId),
    [session, filters, directory, sideId],
  )
  const attributes = useFeatureInfo(pointer?.latitude, pointer?.longitude, painted, { enabled: !mapArmed })
  if (!session) return null
  const attachReadout = (api) => {
    readoutBind.current = api
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <SituationLayer map={map} />
        <OrbatLayer map={map} />
        <VulnerabilityLayer map={map} />
        <DeployCoverageLayer map={map} />
        <LandDeployLayer map={map} />
        <PolygonDrawBridge map={map} />
        <SituationMap
          view={session.mapView}
          serviceUrl={pictureService(session, directory)}
          tileUrl={pictureTileUrl(session, directory)}
          filters={painted}
          sideContext={sideContext}
          resetToken={resetToken}
          onPointer={(next) => {
            pointerRef.current = next
            setPointer(next)
            readoutBind.current?.setPointer?.(next)
            publishReadout(next, zoomRef.current)
          }}
          onView={(next) => {
            if (next.zoom != null) zoomRef.current = next.zoom
            readoutBind.current?.setZoom?.(next.zoom)
            publishReadout(pointerRef.current, next.zoom, next.resolution)
          }}
          onMap={setMap}
        />
        <MapWorkbench map={map} />
        <MeasureHoldLayer map={map} />
        <AirDraftLayer map={map} />
        {attributes.length ? (
          <Box sx={{ position: 'absolute', right: 12, bottom: 12, zIndex: 2, maxWidth: 280, maxHeight: 220, overflow: 'auto', px: 1, py: 0.75, bgcolor: 'background.paper', border: 1, borderColor: 'divider' }}>
            {attributes.map((hit) => (
              <Box key={hit.layerId || hit.code} sx={{ mb: 0.75 }}>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>{hit.label || hit.code}</Typography>
                {(hit.features || []).slice(0, 3).map((feature, index) => (
                  <Typography key={index} variant="caption" component="div" sx={{ whiteSpace: 'normal' }}>
                    {Object.entries(feature || {}).slice(0, 8).map(([key, value]) => `${key}: ${value}`).join(' · ')}
                  </Typography>
                ))}
              </Box>
            ))}
          </Box>
        ) : null}
        {measure ? (
          <Box sx={{ position: 'absolute', top: 12, left: 12, zIndex: 2, px: 1, py: 0.5, bgcolor: 'background.paper', border: 1, borderColor: 'divider' }}>
            <Typography variant="caption">{measure}</Typography>
          </Box>
        ) : null}
        {mapArmed ? (
          <Box
            sx={(theme) => ({
              position: 'absolute',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: theme.zIndex.modal + 1,
              px: 1.25,
              py: 0.75,
              bgcolor: 'background.paper',
              border: 1,
              borderColor: 'primary.main',
              borderRadius: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              pointerEvents: 'auto',
            })}
          >
            <Typography
              component="button"
              variant="caption"
              onClick={() => {
                useLocationPick.getState().disarm()
                usePolygonDraw.getState().disarm()
              }}
              sx={{ border: 0, bgcolor: 'transparent', color: 'primary.main', cursor: 'pointer', font: 'inherit' }}
            >
              Back to form
            </Typography>
          </Box>
        ) : null}
        {readout === 'overlay' ? <MapReadout bind={attachReadout} overlay /> : null}
      </Box>
      {readout === 'bar' ? <MapReadout bind={attachReadout} /> : null}
    </Box>
  )
}
