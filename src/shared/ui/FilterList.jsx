import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Chip,
  Collapse,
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
import * as api from '../../shared/api/client'
import { EMPTY_LIST, EMPTY_OBJECT } from '../lib/empty'
import { ACTIVE_WMS_BUDGET, wouldExceedBudget } from '../map/renderUnits'
import { IconAction } from './IconAction'
import { useToastStore } from '../../features/feedback/useToastStore'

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

/** Name + live opacity slider + switch on one compact row. */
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
    // Throttle live map updates while dragging so OL keeps up.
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
      alignItems="center"
      sx={{
        px: 1.5,
        py: 0.5,
        pl: indent ? 4.5 : 1.5,
        bgcolor: on ? 'action.selected' : 'transparent',
        minHeight: 36,
      }}
    >
      <Typography
        variant="body2"
        title={label}
        noWrap
        sx={{ width: { xs: 88, sm: 110 }, flexShrink: 0, fontWeight: on ? 650 : 500 }}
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
            minWidth: 72,
            mx: 0.5,
            py: 1,
            '& .MuiSlider-thumb': { width: 14, height: 14 },
            '& .MuiSlider-rail': { opacity: 0.35 },
          }}
        />
      ) : (
        <Box sx={{ flex: 1, minWidth: 72 }} />
      )}
      <Switch
        size="small"
        checked={on}
        onChange={(event) => onToggle?.(event.target.checked)}
        inputProps={{ 'aria-label': `${label} visibility` }}
        sx={{ flexShrink: 0 }}
      />
    </Stack>
  )
}

export function FilterList() {
  const filters = useSessionStore((state) => state.session?.filters ?? EMPTY_LIST)
  const refreshSession = useSessionStore((state) => state.refresh)
  const setFilter = useSessionStore((state) => state.setFilter)
  const setMemberFilter = useSessionStore((state) => state.setMemberFilter)
  const ensureMembersRenderMode = useSessionStore((state) => state.ensureMembersRenderMode)
  const setAllFilters = useSessionStore((state) => state.setAllFilters)
  const opacity = useDirectoryStore((state) => state.data?.opacity ?? EMPTY_OBJECT)
  const opacityEnabled = useDirectoryStore((state) => state.data?.flags?.layerOpacity !== false)
  const commit = useCommit()
  const push = useToastStore((state) => state.push)

  const applyMemberOpacity = (groupId, memberId, value) => {
    // Per-member opacity needs separate TileWMS units.
    if (groupId) ensureMembersRenderMode(groupId)
    commit((userId) => api.setLayerOpacity(userId, memberId, value))
  }

  /**
   * Group slider behaviour:
   * - Whole-group WMS mode → opacity on the group id only (still 1 TileWMS).
   * - Members mode → same value on the group id + every currently visible member.
   * Never expands a group into many WMS sources just because opacity changed.
   */
  const applyGroupOpacity = (filter, value) => {
    if (!isGroupFilter(filter)) {
      commit((userId) => api.setLayerOpacity(userId, filter.id, value))
      return
    }
    if (filter.renderMode !== 'members') {
      commit((userId) => api.setLayerOpacity(userId, filter.id, value))
      return
    }
    const entries = [[filter.id, value]]
    for (const member of filter.members || []) {
      if (member.visible) entries.push([member.id, value])
    }
    commit((userId) => api.setLayerOpacities(userId, entries))
  }

  const [expanded, setExpanded] = useState(() => new Set())
  const didRefreshHollow = useRef(false)

  useEffect(() => {
    const hollow = filters.some((filter) => isGroupFilter(filter) && !(filter.members || []).length && filter.layers)
    if (!hollow || didRefreshHollow.current) return
    didRefreshHollow.current = true
    refreshSession().catch(() => {})
  }, [filters, refreshSession])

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

  const toggleExpanded = (id) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const trySetFilter = (id, visible) => {
    const next = filters.map((filter) => {
      if (filter.id !== id) return filter
      if (isGroupFilter(filter)) {
        return {
          ...filter,
          kind: 'group',
          visible,
          renderMode: 'group',
          members: (filter.members || []).map((member) => ({ ...member, visible })),
        }
      }
      return { ...filter, visible }
    })
    if (visible && wouldExceedBudget(filters, next)) {
      push(`Too many single layers on the map (max ${ACTIVE_WMS_BUDGET}). Turn on a whole group instead.`, 'warning')
      return
    }
    setFilter(id, visible)
  }

  const trySetMember = (groupId, memberId, visible) => {
    const next = filters.map((filter) => {
      if (filter.id !== groupId || !isGroupFilter(filter)) return filter
      const members = (filter.members || []).map((member) =>
        member.id === memberId ? { ...member, visible } : member,
      )
      const onCount = members.filter((member) => member.visible).length
      return {
        ...filter,
        kind: 'group',
        members,
        visible: onCount > 0,
        renderMode: onCount === 0 || onCount === members.length ? 'group' : 'members',
      }
    })
    if (visible && wouldExceedBudget(filters, next)) {
      push(`Too many single layers on the map (max ${ACTIVE_WMS_BUDGET}). Keep the whole group on, or turn some off.`, 'warning')
      return
    }
    setMemberFilter(groupId, memberId, visible)
  }

  if (!filters.length) {
    return (
      <Stack spacing={2} alignItems="center" sx={{ py: 4, px: 2, textAlign: 'center' }}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            bgcolor: 'action.hover',
            color: 'text.secondary',
          }}
        >
          <LayersOutlinedIcon />
        </Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>
          No map layers yet
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Add layers or groups under Map Layers. Ungrouped layers appear here too.
        </Typography>
      </Stack>
    )
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box
          sx={{
            width: 40,
            height: 40,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            bgcolor: 'action.hover',
            color: 'primary.main',
            flexShrink: 0,
          }}
        >
          <LayersOutlinedIcon fontSize="small" />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 650, lineHeight: 1.3 }}>
            Map Filters
          </Typography>
        </Box>
      </Stack>

      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
        <Chip size="small" icon={<VisibilityOutlinedIcon />} color={shown ? 'primary' : 'default'} variant={shown ? 'filled' : 'outlined'} label={`${shown} shown`} />
        <Chip size="small" icon={<VisibilityOffOutlinedIcon />} variant="outlined" label={`${hidden} hidden`} />
        <Box sx={{ flex: 1, minWidth: 8 }} />
        <IconAction label="Show all" icon={<VisibilityOutlinedIcon fontSize="small" />} onClick={() => setAllFilters(true)} />
        <IconAction label="Hide all" icon={<VisibilityOffOutlinedIcon fontSize="small" />} onClick={() => setAllFilters(false)} />
        <IconAction
          label="Expand all"
          icon={<ExpandMoreIcon fontSize="small" />}
          onClick={() => setExpanded(new Set(filters.map((filter) => filter.id)))}
        />
        <IconAction label="Collapse all" icon={<ChevronRightIcon fontSize="small" />} onClick={() => setExpanded(new Set())} />
      </Stack>

      <Stack spacing={0.75}>
        {filters.map((filter) => {
          const open = expanded.has(filter.id)
          const state = groupVisibilityState(filter)
          const isGroup = isGroupFilter(filter)
          const memberCount = filter.members?.length || 0
          const onCount = isGroup
            ? filter.renderMode === 'members'
              ? (filter.members || []).filter((member) => member.visible).length
              : filter.visible
                ? memberCount
                : 0
            : filter.visible
              ? 1
              : 0

          return (
            <Box
              key={filter.id}
              sx={{
                borderRadius: 2,
                border: 1,
                borderColor: 'divider',
                bgcolor: 'background.paper',
                overflow: 'hidden',
              }}
            >
              <Stack direction="row" alignItems="center" spacing={0.5} sx={{ pr: 1, bgcolor: 'action.hover', minHeight: 44 }}>
                <IconButton
                  size="small"
                  onClick={() => toggleExpanded(filter.id)}
                  aria-expanded={open}
                  aria-label={open ? `Collapse ${filter.label}` : `Expand ${filter.label}`}
                  sx={{ ml: 0.5 }}
                >
                  {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
                </IconButton>
                <Box
                  sx={{ width: { xs: 88, sm: 120 }, flexShrink: 0, py: 0.75, cursor: 'pointer', minWidth: 0 }}
                  onClick={() => toggleExpanded(filter.id)}
                >
                  <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap title={filter.label}>
                    {filter.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {isGroup
                      ? (filter.renderMode === 'members'
                        ? `${onCount}/${memberCount} layers on`
                        : filter.visible
                          ? (memberCount ? `${memberCount} · 1 WMS` : 'Group WMS')
                          : (memberCount ? `${memberCount} layers` : 'Off'))
                      : filter.visible ? 'Visible' : 'Hidden'}
                  </Typography>
                </Box>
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
                      minWidth: 64,
                      mx: 0.5,
                      py: 1,
                      '& .MuiSlider-thumb': { width: 14, height: 14 },
                      '& .MuiSlider-rail': { opacity: 0.35 },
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
                  sx={{ flexShrink: 0 }}
                />
              </Stack>

              <Collapse in={open} timeout="auto" unmountOnExit>
                <Stack divider={<Box sx={{ borderBottom: 1, borderColor: 'divider' }} />}>
                  {isGroup && memberCount ? (
                    (filter.members || []).map((member) => {
                      const memberOn = filter.renderMode === 'members'
                        ? Boolean(member.visible)
                        : Boolean(filter.visible)
                      const groupOpacity = opacity[filter.id] ?? filter.opacity ?? 1
                      const memberOpacity = filter.renderMode === 'members'
                        ? (opacity[member.id] ?? member.opacity ?? 1)
                        : groupOpacity
                      return (
                        <FilterLayerRow
                          key={member.id}
                          label={member.label}
                          on={memberOn}
                          indent
                          opacityEnabled={opacityEnabled}
                          opacityValue={memberOpacity}
                          onToggle={(visible) => trySetMember(filter.id, member.id, visible)}
                          onOpacityChange={(next) => applyMemberOpacity(filter.id, member.id, next)}
                        />
                      )
                    })
                  ) : (
                    <FilterLayerRow
                      label={filter.label}
                      on={Boolean(filter.visible)}
                      indent
                      opacityEnabled={false}
                      opacityValue={opacity[filter.id] ?? filter.opacity ?? 1}
                      onToggle={(visible) => trySetFilter(filter.id, visible)}
                      onOpacityChange={(next) => commit((userId) => api.setLayerOpacity(userId, filter.id, next))}
                    />
                  )}
                </Stack>
              </Collapse>
            </Box>
          )
        })}
      </Stack>
    </Stack>
  )
}
