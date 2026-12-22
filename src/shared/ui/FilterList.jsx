import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Chip,
  IconButton,
  Slider,
  Stack,
  Switch,
  Typography,
} from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { useCommit, useDirectoryStore } from '../../features/directory/useDirectoryStore'
import { useSessionStore } from '../../features/session/useSessionStore'
import { useVulnerabilityOverlay } from '../../features/vulnerability/useVulnerabilityOverlay'
import * as api from '../../shared/api/client'
import { FunctionalityCodes, hasFunctionality } from '../auth/functionalityCodes'
import { EMPTY_LIST, EMPTY_OBJECT } from '../lib/empty'
import { IconAction } from './IconAction'
import { filterCatalogBySide } from '../map/renderUnits'

const HEADER_HEIGHT = 58
const MEMBER_HEIGHT = 44
const OVERSCAN = 240

function isGroupFilter(filter) {
  return filter?.kind === 'group' || String(filter?.id || '').startsWith('group:')
}

function groupVisibilityState(filter) {
  if (!isGroupFilter(filter)) return filter.visible ? 'all' : 'none'
  const members = filter.members || []
  if (!members.length) return filter.visible ? 'all' : 'none'
  if (filter.renderMode !== 'members') {
    return filter.visible ? 'all' : 'none'
  }
  const on = members.filter((member) => member.visible).length
  if (on === 0) return 'none'
  if (on === members.length) return 'all'
  return 'mixed'
}

function FilterLayerRow({
  label,
  on,
  opacityValue,
  opacityEnabled,
  onToggle,
  onOpacityChange,
  indent = false,
}) {
  const [draft, setDraft] = useState(opacityValue)
  const liveRef = useRef(null)
  useEffect(() => { setDraft(opacityValue) }, [opacityValue])

  const pushOpacity = (next) => {
    setDraft(next)
    if (liveRef.current) cancelAnimationFrame(liveRef.current)
    liveRef.current = requestAnimationFrame(() => {
      liveRef.current = null
      onOpacityChange?.(next)
    })
  }

  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        px: 1,
        width: '100%',
        height: '100%',
        pl: indent ? 4.5 : 1,
        bgcolor: on ? 'action.selected' : 'transparent',
        boxSizing: 'border-box',
      }}
    >
      <Typography
        component="span"
        variant="body2"
        title={label}
        noWrap
        sx={{
          width: { xs: 88, sm: 110 },
          flexShrink: 0,
          alignSelf: 'stretch',
          display: 'flex',
          alignItems: 'center',
          m: 0,
          p: 0,
          lineHeight: 1,
          fontWeight: on ? 650 : 500,
        }}
      >
        {label}
      </Typography>
      {opacityEnabled && on ? (
        <Slider
          size="small"
          min={0.15}
          max={1}
          step={0.01}
          value={Number.isFinite(draft) ? draft : 1}
          valueLabelDisplay="auto"
          valueLabelFormat={(value) => `${Math.round(value * 100)}%`}
          onChange={(_, next) => pushOpacity(next)}
          onChangeCommitted={(_, next) => {
            setDraft(next)
            onOpacityChange?.(next)
          }}
          sx={{
            flex: 1,
            alignSelf: 'center',
            minWidth: 72,
            mx: 0.75,
            my: 0,
            p: 0,
            height: 16,
            '& .MuiSlider-rail, & .MuiSlider-track': {
              height: 4,
              top: '50%',
              transform: 'translateY(-50%)',
            },
            '& .MuiSlider-thumb': {
              width: 14,
              height: 14,
              border: '2px solid',
              borderColor: 'background.paper',
            },
          }}
        />
      ) : (
        <Box sx={{ flex: 1, minWidth: 72, alignSelf: 'center' }} />
      )}
      <Switch
        size="small"
        checked={on}
        onChange={(event) => onToggle?.(event.target.checked)}
        inputProps={{ 'aria-label': `${label} visibility` }}
        sx={{ flexShrink: 0, alignSelf: 'center', m: 0 }}
      />
    </Stack>
  )
}

function flattenFilters(filters, expanded) {
  const rows = []
  for (const filter of filters) {
    rows.push({ key: `h:${filter.id}`, kind: 'header', filter, height: HEADER_HEIGHT })
    if (!expanded.has(filter.id)) continue
    const isGroup = isGroupFilter(filter)
    const members = filter.members || []
    if (isGroup && members.length) {
      for (const member of members) {
        rows.push({ key: `m:${filter.id}:${member.id}`, kind: 'member', filter, member, height: MEMBER_HEIGHT })
      }
    } else {
      rows.push({ key: `m:${filter.id}:self`, kind: 'self', filter, height: MEMBER_HEIGHT })
    }
  }
  return rows
}

export function FilterList() {
  const rawFilters = useSessionStore((state) => state.session?.filters ?? EMPTY_LIST)
  const sideId = useSessionStore((state) => state.session?.me?.homeSideId ?? state.session?.me?.administeredSideId)
  const canSeeVaVp = useSessionStore((state) => hasFunctionality(state.session?.functionalities, FunctionalityCodes.MANAGE_VA_VP)
    || hasFunctionality(state.session?.functionalities, FunctionalityCodes.VIEW_VA_VP))
  const filters = useMemo(() => filterCatalogBySide(rawFilters, sideId), [rawFilters, sideId])
  const refreshSession = useSessionStore((state) => state.refresh)
  const setFilter = useSessionStore((state) => state.setFilter)
  const setMemberFilter = useSessionStore((state) => state.setMemberFilter)
  const ensureMembersRenderMode = useSessionStore((state) => state.ensureMembersRenderMode)
  const setAllFilters = useSessionStore((state) => state.setAllFilters)
  const showVa = useVulnerabilityOverlay((state) => state.showVa)
  const showVp = useVulnerabilityOverlay((state) => state.showVp)
  const setShowVa = useVulnerabilityOverlay((state) => state.setShowVa)
  const setShowVp = useVulnerabilityOverlay((state) => state.setShowVp)
  const opacity = useDirectoryStore((state) => state.data?.opacity ?? EMPTY_OBJECT)
  const opacityEnabled = useDirectoryStore((state) => state.data?.flags?.layerOpacity !== false)
  const commit = useCommit()
  const opacityFrame = useRef(null)

  const applyMemberOpacity = (groupId, memberId, value) => {
    if (groupId) ensureMembersRenderMode(groupId)
    commit((userId) => api.setLayerOpacity(userId, memberId, value))
  }

  const applyGroupOpacity = (filter, value) => {
    if (opacityFrame.current) cancelAnimationFrame(opacityFrame.current)
    opacityFrame.current = requestAnimationFrame(() => {
      opacityFrame.current = null
      if (!isGroupFilter(filter) || filter.renderMode !== 'members') {
        commit((userId) => api.setLayerOpacity(userId, filter.id, value))
        return
      }
      const entries = [[filter.id, value]]
      for (const member of filter.members || []) {
        if (member.visible) entries.push([member.id, value])
      }
      commit((userId) => api.setLayerOpacities(userId, entries))
    })
  }

  const [expanded, setExpanded] = useState(() => new Set())
  const didRefreshHollow = useRef(false)
  const scrollerRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(360)

  useEffect(() => {
    const hollow = filters.some((filter) => isGroupFilter(filter) && !(filter.members || []).length && filter.layers)
    if (!hollow || didRefreshHollow.current) return
    didRefreshHollow.current = true
    refreshSession().catch(() => {})
  }, [filters, refreshSession])

  useEffect(() => {
    const node = scrollerRef.current
    if (!node) return undefined
    const measure = () => setViewport(node.clientHeight || 360)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [filters.length])

  const { shown, hidden } = useMemo(() => {
    let on = 0
    let total = 0
    for (const filter of filters) {
      if (isGroupFilter(filter) && (filter.members || []).length) {
        total += filter.members.length
        if (filter.renderMode === 'members') {
          on += filter.members.filter((member) => member.visible).length
        } else if (filter.visible) {
          on += filter.members.length
        }
      } else {
        total += 1
        if (filter.visible) on += 1
      }
    }
    return { shown: on, hidden: Math.max(0, total - on) }
  }, [filters])

  const rows = useMemo(() => {
    let top = 0
    return flattenFilters(filters, expanded).map((row) => {
      const placed = { ...row, top }
      top += row.height
      return placed
    })
  }, [filters, expanded])
  const totalHeight = rows.length ? rows[rows.length - 1].top + rows[rows.length - 1].height : 0
  const visibleRows = rows.filter((row) => row.top + row.height >= scrollTop - OVERSCAN && row.top <= scrollTop + viewport + OVERSCAN)

  const anyExpandedClosed = filters.some((filter) => !expanded.has(filter.id))

  const trySetFilter = (id, visible) => {
    setFilter(id, visible)
  }

  const trySetMember = (groupId, memberId, visible) => {
    setMemberFilter(groupId, memberId, visible)
  }

  if (!filters.length) {
    return (
      <Stack spacing={1} sx={{ alignItems: 'center', py: 3, px: 1, textAlign: 'center' }}>
        <LayersOutlinedIcon color="disabled" />
        <Typography variant="body2" sx={{ fontWeight: 650 }}>
          No map layers yet
        </Typography>
      </Stack>
    )
  }

  return (
    <Stack spacing={1} sx={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      {canSeeVaVp ? (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', px: 0.5 }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Typography variant="body2">VA</Typography>
            <Switch size="small" checked={showVa} onChange={(event) => setShowVa(event.target.checked)} inputProps={{ 'aria-label': 'Show VAs' }} />
          </Stack>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Typography variant="body2">VP</Typography>
            <Switch size="small" checked={showVp} onChange={(event) => setShowVp(event.target.checked)} inputProps={{ 'aria-label': 'Show VPs' }} />
          </Stack>
        </Stack>
      ) : null}
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip size="small" icon={<VisibilityOutlinedIcon />} color={shown ? 'primary' : 'default'} variant={shown ? 'filled' : 'outlined'} label={`${shown} shown`} />
        <Chip size="small" icon={<VisibilityOffOutlinedIcon />} variant="outlined" label={`${hidden} hidden`} />
        <Box sx={{ flex: 1, minWidth: 8 }} />
        <IconAction
          label="All on"
          icon={<VisibilityOutlinedIcon fontSize="small" />}
          onClick={() => setAllFilters(true)}
        />
        <IconAction
          label="All off"
          icon={<VisibilityOffOutlinedIcon fontSize="small" />}
          onClick={() => setAllFilters(false)}
        />
        <IconAction
          label={anyExpandedClosed ? 'Expand all' : 'Collapse all'}
          icon={anyExpandedClosed ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          onClick={() => setExpanded(anyExpandedClosed ? new Set(filters.map((filter) => filter.id)) : new Set())}
        />
      </Stack>

      <Box
        ref={scrollerRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}
      >
        <Box sx={{ position: 'relative', height: totalHeight }}>
          {visibleRows.map((row) => {
            if (row.kind === 'header') {
              const filter = row.filter
              const open = expanded.has(filter.id)
              const state = groupVisibilityState(filter)
              return (
                <Box
                  key={row.key}
                  sx={{
                    position: 'absolute',
                    top: row.top,
                    left: 0,
                    right: 0,
                    height: row.height - 6,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                    bgcolor: 'background.paper',
                    overflow: 'visible',
                    boxSizing: 'border-box',
                  }}
                >
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', px: 0.5, height: '100%', overflow: 'visible' }}>
                    <IconButton
                      size="small"
                      onClick={() => setExpanded((current) => {
                        const next = new Set(current)
                        if (next.has(filter.id)) next.delete(filter.id)
                        else next.add(filter.id)
                        return next
                      })}
                      aria-expanded={open}
                      aria-label={open ? `Collapse ${filter.label}` : `Expand ${filter.label}`}
                      sx={{ alignSelf: 'center' }}
                    >
                      {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
                    </IconButton>
                    <Typography
                      component="span"
                      variant="body2"
                      noWrap
                      title={filter.label}
                      onClick={() => setExpanded((current) => {
                        const next = new Set(current)
                        if (next.has(filter.id)) next.delete(filter.id)
                        else next.add(filter.id)
                        return next
                      })}
                      sx={{
                        width: { xs: 96, sm: 132 },
                        flexShrink: 0,
                        alignSelf: 'stretch',
                        display: 'flex',
                        alignItems: 'center',
                        m: 0,
                        p: 0,
                        lineHeight: 1,
                        cursor: 'pointer',
                        fontWeight: 650,
                      }}
                    >
                      {filter.label}
                    </Typography>
                    {opacityEnabled && state !== 'none' ? (
                      <Slider
                        size="small"
                        min={0.15}
                        max={1}
                        step={0.01}
                        value={Number(opacity[filter.id] ?? filter.opacity ?? 1)}
                        valueLabelDisplay="auto"
                        valueLabelFormat={(value) => `${Math.round(value * 100)}%`}
                        onChange={(_, next) => applyGroupOpacity(filter, next)}
                        onChangeCommitted={(_, next) => applyGroupOpacity(filter, next)}
                        aria-label={`${filter.label} opacity`}
                        sx={{
                          flex: 1,
                          alignSelf: 'center',
                          minWidth: 72,
                          mx: 0.75,
                          my: 0,
                          p: 0,
                          height: 16,
                          '& .MuiSlider-rail, & .MuiSlider-track': {
                            height: 4,
                            top: '50%',
                            transform: 'translateY(-50%)',
                          },
                          '& .MuiSlider-thumb': {
                            width: 14,
                            height: 14,
                            border: '2px solid',
                            borderColor: 'background.paper',
                          },
                        }}
                      />
                    ) : (
                      <Box sx={{ flex: 1, minWidth: 64 }} />
                    )}
                    <Switch
                      size="small"
                      checked={state !== 'none'}
                      onChange={(event) => trySetFilter(filter.id, event.target.checked)}
                      inputProps={{ 'aria-label': `${filter.label} visibility` }}
                      sx={{ flexShrink: 0, alignSelf: 'center' }}
                    />
                  </Stack>
                </Box>
              )
            }
            if (row.kind === 'member') {
              const filter = row.filter
              const member = row.member
              const memberOn = filter.renderMode === 'members' ? Boolean(member.visible) : Boolean(filter.visible)
              const groupOpacity = opacity[filter.id] ?? filter.opacity ?? 1
              const memberOpacity = filter.renderMode === 'members'
                ? (opacity[member.id] ?? member.opacity ?? 1)
                : groupOpacity
              return (
                <Box key={row.key} sx={{ position: 'absolute', top: row.top, left: 0, right: 0, height: row.height, display: 'flex', alignItems: 'center' }}>
                  <FilterLayerRow
                    label={member.label}
                    on={memberOn}
                    indent
                    opacityEnabled={opacityEnabled}
                    opacityValue={memberOpacity}
                    onToggle={(visible) => trySetMember(filter.id, member.id, visible)}
                    onOpacityChange={(next) => applyMemberOpacity(filter.id, member.id, next)}
                  />
                </Box>
              )
            }
            const filter = row.filter
            return (
              <Box key={row.key} sx={{ position: 'absolute', top: row.top, left: 0, right: 0, height: row.height, display: 'flex', alignItems: 'center' }}>
                <FilterLayerRow
                  label={filter.label}
                  on={Boolean(filter.visible)}
                  indent
                  opacityEnabled={false}
                  opacityValue={opacity[filter.id] ?? filter.opacity ?? 1}
                  onToggle={(visible) => trySetFilter(filter.id, visible)}
                  onOpacityChange={(next) => commit((userId) => api.setLayerOpacity(userId, filter.id, next))}
                />
              </Box>
            )
          })}
        </Box>
      </Box>
    </Stack>
  )
}
