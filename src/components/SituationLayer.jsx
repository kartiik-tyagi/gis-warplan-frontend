import { useEffect, useMemo, useState } from 'react'
import { Box, Chip, Divider, Paper, Stack, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import Cluster from 'ol/source/Cluster'
import { fromLonLat } from 'ol/proj'
import { Circle, Fill, Stroke, Style, Text } from 'ol/style'
import { get } from '../shared/api/http'
import { themeFromEntity } from '../shared/api/mappers'
import { applySideIconColor } from '../shared/icons/iconTheme'
import { createAppTheme } from '../shared/theme/createAppTheme'
import { useOrbatPicture } from '../features/orbat/useOrbatPicture'
import { useSituation } from '../features/situation/useSituation'
import { mapDrawingActive } from '../shared/map/mapDrawing'
import { CLUSTER_DISTANCE, CLUSTER_MIN_DISTANCE, cachedIcon, finite, loadIcon, mapSymbol, membersOf, zoomUntilOneSeparates } from './orbatMarkers'

/** Side id -> theme with Side Icon Color as primary for themed SVG paints. */
function useTeamIconThemes() {
  const [rows, setRows] = useState({ sides: [], themes: [] })
  useEffect(() => {
    let live = true
    Promise.all([get('/sides').catch(() => []), get('/themes').catch(() => [])]).then(([sides, themes]) => {
      if (live) setRows({ sides: sides || [], themes: themes || [] })
    })
    return () => { live = false }
  }, [])
  return useMemo(() => {
    const byTheme = new Map()
    rows.themes.forEach((row) => {
      if (row?.id == null) return
      byTheme.set(String(row.id), createAppTheme(themeFromEntity(row)))
    })
    const bySide = new Map()
    rows.sides.forEach((side) => {
      const theme = byTheme.get(String(side.themeId))
      if (theme) bySide.set(String(side.id), applySideIconColor(theme, side.colour))
    })
    return bySide
  }, [rows])
}

function samePlace(items) {
  if (items.length < 2) return false
  const firstLat = Number(items[0].latitude).toFixed(4)
  const firstLon = Number(items[0].longitude).toFixed(4)
  return items.every((item) => Number(item.latitude).toFixed(4) === firstLat && Number(item.longitude).toFixed(4) === firstLon)
}

function HoverRow({ label, value }) {
  if (!value) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="caption" color="text.primary" sx={{ textAlign: 'right', wordBreak: 'break-word' }}>
        {value}
      </Typography>
    </Stack>
  )
}

function HoverCard() {
  const hover = useSituation((state) => state.hover)
  if (!hover?.items?.length) return null
  const items = hover.items
  const single = items.length === 1 ? items[0] : null
  const accent = single?.colour || 'primary.main'
  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        left: hover.x + 14,
        top: hover.y + 14,
        zIndex: 1400,
        minWidth: 220,
        maxWidth: 300,
        pointerEvents: 'none',
        bgcolor: 'background.paper',
        color: 'text.primary',
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        overflow: 'hidden',
      }}
    >
      <Box sx={{ height: 4, bgcolor: accent }} />
      {single ? (
        <Box sx={{ px: 1.5, py: 1.25 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.25 }}>
              {single.name}
            </Typography>
            <Chip
              size="small"
              label={single.typeName || 'Node'}
              color="primary"
              variant="outlined"
              sx={{ height: 20, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
            />
          </Stack>
          {(single.code || single.locationName || single.homeSideName || single.parentName || single.orbatName) ? (
            <>
              <Divider sx={{ mb: 0.75 }} />
              <Stack spacing={0.4}>
                <HoverRow label="Code" value={single.code} />
                <HoverRow label="Location" value={single.locationName} />
                <HoverRow label="Side" value={single.homeSideName} />
                <HoverRow label="Orbatted To" value={single.parentName} />
                <HoverRow label="ORBAT" value={single.orbatName} />
              </Stack>
            </>
          ) : null}
        </Box>
      ) : (
        <Box sx={{ px: 1.5, py: 1.25 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {items.length} Units
            </Typography>
            <Chip
              size="small"
              label={samePlace(items) ? 'Co-located' : 'Cluster'}
              color="primary"
              sx={{ height: 20, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
            />
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            {samePlace(items) ? 'They share one position.' : 'Zoom in to separate them.'}
          </Typography>
          <Divider sx={{ mb: 0.75 }} />
          <Stack spacing={0.4}>
            {items.slice(0, 6).map((item) => (
              <Stack key={item.id} direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography variant="caption" sx={{ fontWeight: 600 }} noWrap>
                  {item.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {item.typeName || 'Node'}
                </Typography>
              </Stack>
            ))}
            {items.length > 6 ? (
              <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600, pt: 0.25 }}>
                +{items.length - 6} more
              </Typography>
            ) : null}
          </Stack>
        </Box>
      )}
    </Paper>
  )
}

function detailOf(feature) {
  return {
    id: feature.get('nodeId'),
    name: feature.get('name') || 'Node',
    typeName: feature.get('typeName') || '',
    code: feature.get('code') || '',
    locationName: feature.get('locationName') || '',
    homeSideName: feature.get('homeSideName') || '',
    parentName: feature.get('parentName') || '',
    orbatName: feature.get('orbatName') || '',
    colour: feature.get('colour') || '',
    latitude: feature.get('latitude'),
    longitude: feature.get('longitude'),
  }
}

/** Read-only markers for the finalized playing ORBATs the signed-in user is allowed to see. */
export function SituationLayer({ map }) {
  const viewerTheme = useTheme()
  const teamThemes = useTeamIconThemes()
  const orbats = useSituation((state) => state.orbats)
  const editorOpen = useOrbatPicture((state) => state.active)
  const [iconsReady, setIconsReady] = useState(0)

  useEffect(() => {
    if (!map) return undefined
    const source = new VectorSource()
    const clusters = new Cluster({ distance: CLUSTER_DISTANCE, minDistance: CLUSTER_MIN_DISTANCE, source })
    const layer = new VectorLayer({ source: clusters, zIndex: 15 })
    map.addLayer(layer)

    const onClick = (event) => {
      if (mapDrawingActive(map)) return
      const hit = map.forEachFeatureAtPixel(event.pixel, (feature) => feature, { layerFilter: (item) => item === layer })
      const members = membersOf(hit)
      if (members.length < 2) return
      const zoom = zoomUntilOneSeparates(map.getView(), source.getFeatures(), members)
      if (zoom == null) return
      const view = map.getView()
      view.cancelAnimations()
      view.animate({ center: hit.getGeometry().getCoordinates(), zoom, duration: 280 })
    }
    let moveFrame = 0
    const onMove = (event) => {
      if (event.dragging) return
      const clientX = event.originalEvent.clientX
      const clientY = event.originalEvent.clientY
      const pixel = map.getEventPixel(event.originalEvent)
      if (moveFrame) return
      moveFrame = requestAnimationFrame(() => {
        moveFrame = 0
        const hit = map.forEachFeatureAtPixel(pixel, (feature) => feature, { layerFilter: (item) => item === layer })
        const items = membersOf(hit).map(detailOf).filter((item) => item.id)
        if (!items.length) {
          useSituation.getState().clearHover()
          return
        }
        useSituation.getState().showHover({ x: clientX, y: clientY, items })
      })
    }
    const onLeave = () => useSituation.getState().clearHover()
    map.getViewport().addEventListener('pointerleave', onLeave)
    map.on('singleclick', onClick)
    map.on('pointermove', onMove)
    layer.set('situation', true)
    layer.set('situationSource', source)

    return () => {
      if (moveFrame) cancelAnimationFrame(moveFrame)
      map.getViewport().removeEventListener('pointerleave', onLeave)
      map.un('pointermove', onMove)
      map.un('singleclick', onClick)
      map.removeLayer(layer)
      useSituation.getState().clearHover()
    }
  }, [map])

  useEffect(() => {
    if (!map) return
    const layer = map.getLayers().getArray().find((item) => item.get('situation'))
    if (!layer) return
    const source = layer.get('situationSource')
    if (!source) return
    source.clear()
    if (editorOpen) {
      useSituation.getState().clearHover()
      return
    }
    const placed = []
    orbats.forEach((orbat) => {
      const byId = new Map((orbat.nodes || []).map((node) => [node.id, node]))
      ;(orbat.nodes || []).forEach((node) => {
        if (finite(node.latitude) == null || finite(node.longitude) == null) return
        const parent = node.parentId ? byId.get(node.parentId) : null
        placed.push({ node, orbat, parentName: parent?.name || '' })
      })
    })
    const pending = []
    const seen = new Set()
    placed.forEach(({ node, orbat }) => {
      const iconTheme = teamThemes.get(String(orbat.sideId))
      if (!iconTheme || !node.iconPath || cachedIcon(node.iconPath, iconTheme)) return
      const key = `${orbat.sideId}\n${node.iconPath}`
      if (seen.has(key)) return
      seen.add(key)
      pending.push(loadIcon(node.iconPath, iconTheme))
    })
    if (pending.length) Promise.all(pending).then(() => setIconsReady((value) => value + 1))
    const byFeature = new Map()
    placed.forEach(({ node, orbat, parentName }) => {
      const feature = new Feature({ geometry: new Point(fromLonLat([finite(node.longitude), finite(node.latitude)])) })
      feature.set('nodeId', node.id)
      feature.set('name', node.short_name || node.name || 'Node')
      feature.set('typeName', node.nodeTypeName || '')
      feature.set('code', node.code || '')
      feature.set('locationName', node.location_name || '')
      feature.set('homeSideName', node.homeSideName || '')
      feature.set('parentName', parentName)
      feature.set('orbatName', orbat.name || '')
      feature.set('colour', orbat.colour || '#2f6fed')
      feature.set('iconPath', node.iconPath || '')
      feature.set('iconTheme', teamThemes.get(String(orbat.sideId)) || null)
      feature.set('latitude', node.latitude)
      feature.set('longitude', node.longitude)
      source.addFeature(feature)
      byFeature.set(node.id, feature)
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
      const member = members[0]
      const nodeId = member?.get('nodeId')
      if (!byFeature.get(nodeId)) return null
      const iconTheme = member.get('iconTheme')
      const symbol = iconTheme ? mapSymbol(cachedIcon(member.get('iconPath'), iconTheme)) : null
      const colour = member.get('colour') || '#2f6fed'
      const key = `n:${nodeId}:${member.get('name')}:${colour}:${symbol ? 1 : 0}`
      let style = styles.get(key)
      if (!style) {
        style = new Style({
          image: symbol
            ? symbol.image
            : new Circle({ radius: 6, fill: new Fill({ color: colour }), stroke: new Stroke({ color: viewerTheme.palette.background.paper, width: 2 }) }),
          text: new Text({
            text: member.get('name') || '',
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
  }, [map, orbats, editorOpen, iconsReady, teamThemes, viewerTheme])

  return <HoverCard />
}
