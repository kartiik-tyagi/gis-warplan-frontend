import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Chip,
  IconButton,
  MenuItem,
  Paper,
  Popover,
  Select,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import FastForwardIcon from '@mui/icons-material/FastForward'
import FastRewindIcon from '@mui/icons-material/FastRewind'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import StopIcon from '@mui/icons-material/Stop'
import { DEMO_DOCK_BOTTOM } from './demoLayout'
import { DRY_RUN_SPEEDS, fetchSimulatorTimeline, STEP_UNITS } from './mockApi'
import { useDemoUiStore } from './useDemoUiStore'

const barSx = {
  position: 'fixed',
  left: '50%',
  bottom: DEMO_DOCK_BOTTOM,
  transform: 'translateX(-50%)',
  zIndex: 1340,
  bgcolor: 'background.paper',
  color: 'text.primary',
  border: 1,
  borderColor: 'divider',
  boxShadow: '0 -2px 14px rgba(0,0,0,0.14)',
}

const toggleSx = {
  '& .MuiToggleButton-root': {
    px: 0.75,
    py: 0,
    minHeight: 26,
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'none',
    lineHeight: 1.2,
  },
}

function formatSimTime(ms) {
  if (ms == null) return '—'
  try {
    return new Date(ms).toLocaleString([], {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return '—'
  }
}

function toLocalInput(ms) {
  if (ms == null) return ''
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInput(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.getTime()
}

function unitLabel(id) {
  return STEP_UNITS.find((unit) => unit.id === id)?.label || id
}

export function SimulatorSeekbar() {
  const collapsed = useDemoUiStore((state) => state.seekbarCollapsed)
  const setSeekbarCollapsed = useDemoUiStore((state) => state.setSeekbarCollapsed)
  const timeline = useDemoUiStore((state) => state.timeline)
  const setTimeline = useDemoUiStore((state) => state.setTimeline)
  const playing = useDemoUiStore((state) => state.playing)
  const play = useDemoUiStore((state) => state.play)
  const pause = useDemoUiStore((state) => state.pause)
  const stop = useDemoUiStore((state) => state.stop)
  const speed = useDemoUiStore((state) => state.speed)
  const setSpeed = useDemoUiStore((state) => state.setSpeed)
  const mode = useDemoUiStore((state) => state.mode)
  const setMode = useDemoUiStore((state) => state.setMode)
  const runKind = useDemoUiStore((state) => state.runKind)
  const setRunKind = useDemoUiStore((state) => state.setRunKind)
  const updateIntervals = useDemoUiStore((state) => state.updateIntervals)
  const setUpdateInterval = useDemoUiStore((state) => state.setUpdateInterval)
  const positionMs = useDemoUiStore((state) => state.positionMs)
  const setPositionMs = useDemoUiStore((state) => state.setPositionMs)
  const range = useDemoUiStore((state) => state.range)
  const seekBy = useDemoUiStore((state) => state.seekBy)
  const seekToEvent = useDemoUiStore((state) => state.seekToEvent)
  const autoPauseAt = useDemoUiStore((state) => state.autoPauseAt)
  const setAutoPauseAt = useDemoUiStore((state) => state.setAutoPauseAt)

  const settingsBtnRef = useRef(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const closeSettings = () => setSettingsOpen(false)
  const toggleSettings = () => setSettingsOpen((open) => !open)

  useEffect(() => {
    let live = true
    fetchSimulatorTimeline()
      .then((data) => {
        if (live) setTimeline(data)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [setTimeline])

  const allEvents = useMemo(() => {
    if (!timeline?.domains) return []
    return Object.entries(timeline.domains)
      .flatMap(([key, domain]) =>
        (domain.events || []).map((event) => ({
          ...event,
          domainKey: key,
          domainLabel: domain.label,
          color: domain.color,
        })),
      )
      .sort((a, b) => a.at - b.at)
  }, [timeline])

  const nearestEvent = useMemo(() => {
    if (!allEvents.length || positionMs == null) return null
    return allEvents.reduce((best, event) => {
      if (!best) return event
      return Math.abs(event.at - positionMs) < Math.abs(best.at - positionMs) ? event : best
    }, null)
  }, [allEvents, positionMs])

  const clockSpeed = runKind === 'normal' ? 1 : speed

  useEffect(() => {
    if (!playing || clockSpeed <= 0 || range.startMs == null) return undefined
    const tickMs = 250
    const id = setInterval(() => {
      const state = useDemoUiStore.getState()
      const rate = state.runKind === 'normal' ? 1 : state.speed
      if (rate <= 0) return
      const current = state.positionMs
      if (current == null || state.range.endMs == null) return
      const next = Math.min(state.range.endMs, current + tickMs * rate)
      const pauseAt = fromLocalInput(state.autoPauseAt)
      if (pauseAt != null && current < pauseAt && next >= pauseAt) {
        state.setPositionMs(pauseAt)
        state.pause()
        return
      }
      if (next >= state.range.endMs) {
        state.setPositionMs(state.range.endMs)
        state.pause()
        return
      }
      state.setPositionMs(next)
    }, tickMs)
    return () => clearInterval(id)
  }, [playing, clockSpeed, range.startMs])

  const seekBack = () => (mode === 'event' ? seekToEvent(-1) : seekBy(-30_000))
  const seekForward = () => (mode === 'event' ? seekToEvent(1) : seekBy(30_000))

  if (collapsed) {
    return (
      <Paper
        elevation={0}
        sx={{
          ...barSx,
          height: 36,
          px: 0.75,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: 0.4,
          maxWidth: 'min(400px, calc(100vw - 340px))',
        }}
      >
        <IconButton size="small" color="primary" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? pause() : play())}>
          {playing ? <PauseIcon sx={{ fontSize: 18 }} /> : <PlayArrowIcon sx={{ fontSize: 18 }} />}
        </IconButton>
        <Typography noWrap sx={{ fontSize: 11, fontWeight: 700 }}>
          {mode === 'event' ? 'Event' : 'Time'} · {runKind === 'dryrun' ? `${speed}x` : '1x'} · {formatSimTime(positionMs)}
        </Typography>
        <IconButton size="small" aria-label="Expand simulator" onClick={() => setSeekbarCollapsed(false)}>
          <KeyboardArrowUpIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Paper>
    )
  }

  return (
    <>
      <Paper
        elevation={0}
        sx={{
          ...barSx,
          width: 'min(580px, calc(100vw - 340px))',
          px: 1,
          pt: 0.55,
          pb: 0.7,
          borderRadius: 2,
        }}
      >
        <Stack spacing={0.4}>
          {/* 1. Choose basis → 2. Choose how to run */}
          <Stack direction="row" spacing={0.5} alignItems="center" useFlexGap flexWrap="wrap">
            <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_e, value) => value && setMode(value)} sx={toggleSx}>
              <ToggleButton value="time">Time</ToggleButton>
              <ToggleButton value="event">Event</ToggleButton>
            </ToggleButtonGroup>

            <ToggleButtonGroup exclusive size="small" value={runKind} onChange={(_e, value) => value && setRunKind(value)} sx={toggleSx}>
              <ToggleButton value="normal">Normal</ToggleButton>
              <ToggleButton value="dryrun">Dry run</ToggleButton>
            </ToggleButtonGroup>

            {runKind === 'dryrun' ? (
              <Stack direction="row" spacing={0.25}>
                {DRY_RUN_SPEEDS.map((value) => (
                  <Chip
                    key={value}
                    size="small"
                    label={`${value}x`}
                    color={speed === value ? 'primary' : 'default'}
                    variant={speed === value ? 'filled' : 'outlined'}
                    onClick={() => setSpeed(value)}
                    clickable
                    sx={{ height: 22, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.55 } }}
                  />
                ))}
              </Stack>
            ) : (
              <Chip size="small" label="1x" color="primary" sx={{ height: 22, fontSize: 10, fontWeight: 700 }} />
            )}

            <Box sx={{ flex: 1 }} />

            <Tooltip title="Update intervals" disableHoverListener={settingsOpen}>
              <IconButton
                ref={settingsBtnRef}
                size="small"
                aria-label="Update intervals"
                aria-expanded={settingsOpen}
                aria-haspopup="dialog"
                onMouseDown={(event) => {
                  // Stop Popover from treating the toggle click as an outside-close,
                  // which would race the button and reopen immediately.
                  if (settingsOpen) event.preventDefault()
                }}
                onClick={toggleSettings}
              >
                <SettingsOutlinedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
            <IconButton size="small" aria-label="Collapse simulator" onClick={() => setSeekbarCollapsed(true)}>
              <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>

          {/* Transport */}
          <Stack direction="row" spacing={0.25} alignItems="center">
            <IconButton size="small" onClick={seekBack} aria-label="Seek back">
              <FastRewindIcon sx={{ fontSize: 18 }} />
            </IconButton>
            <IconButton
              size="small"
              color="primary"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => (playing ? pause() : play())}
              sx={{ bgcolor: 'action.hover' }}
            >
              {playing ? <PauseIcon sx={{ fontSize: 20 }} /> : <PlayArrowIcon sx={{ fontSize: 20 }} />}
            </IconButton>
            <IconButton size="small" aria-label="Stop" onClick={stop}>
              <StopIcon sx={{ fontSize: 18 }} />
            </IconButton>
            <IconButton size="small" onClick={seekForward} aria-label="Seek forward">
              <FastForwardIcon sx={{ fontSize: 18 }} />
            </IconButton>

            <Typography sx={{ fontSize: 11, fontWeight: 700, minWidth: 120, px: 0.5 }}>
              {formatSimTime(positionMs)}
            </Typography>

            <Stack direction="row" spacing={0.3} sx={{ ml: 'auto' }}>
              {['air', 'land', 'water'].map((key) => {
                const meta = timeline?.domains?.[key]
                return (
                  <Chip
                    key={key}
                    size="small"
                    label={`${meta?.label || key} ${unitLabel(updateIntervals[key])}`}
                    sx={{
                      height: 20,
                      fontSize: 9,
                      fontWeight: 700,
                      bgcolor: meta?.color || 'grey.600',
                      color: '#fff',
                      '& .MuiChip-label': { px: 0.55 },
                    }}
                  />
                )
              })}
            </Stack>
          </Stack>

          <Slider
            size="small"
            min={range.startMs || 0}
            max={range.endMs || 1}
            step={mode === 'event' ? null : 60_000}
            marks={mode === 'event' ? allEvents.map((event) => ({ value: event.at })) : false}
            value={positionMs ?? range.startMs ?? 0}
            onChange={(_event, value) => {
              const next = Array.isArray(value) ? value[0] : value
              setPositionMs(next)
            }}
            valueLabelDisplay="auto"
            valueLabelFormat={(value) => formatSimTime(value)}
            disabled={range.startMs == null}
            sx={{
              mx: 0.5,
              py: 0.2,
              '& .MuiSlider-thumb': { width: 12, height: 12 },
              '& .MuiSlider-mark': { width: 4, height: 4, borderRadius: '50%' },
            }}
          />
        </Stack>
      </Paper>

      <Popover
        open={settingsOpen}
        anchorEl={settingsBtnRef.current}
        onClose={(event, reason) => {
          if (reason === 'backdropClick' && settingsBtnRef.current?.contains(event.target)) {
            return
          }
          closeSettings()
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        marginThreshold={12}
        disableScrollLock
        disableRestoreFocus
        slotProps={{
          paper: {
            sx: {
              p: 1.25,
              width: 260,
              zIndex: 1500,
              border: 1,
              borderColor: 'divider',
            },
          },
        }}
      >
        <Stack spacing={1}>
          {['air', 'land', 'water'].map((key) => {
            const meta = timeline?.domains?.[key]
            return (
              <Stack key={key} direction="row" spacing={1} alignItems="center">
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: meta?.color || 'grey.500', flexShrink: 0 }} />
                <Typography sx={{ width: 48, fontSize: 12, fontWeight: 700 }}>{meta?.label || key}</Typography>
                <Select
                  size="small"
                  fullWidth
                  value={updateIntervals[key]}
                  onChange={(event) => setUpdateInterval(key, event.target.value)}
                  MenuProps={{
                    // Keep menu in the Popover tree so choosing a value does not close settings.
                    disablePortal: true,
                    disableScrollLock: true,
                    anchorOrigin: { vertical: 'top', horizontal: 'left' },
                    transformOrigin: { vertical: 'bottom', horizontal: 'left' },
                    marginThreshold: 8,
                    sx: { zIndex: 1600 },
                  }}
                  sx={{ height: 30, fontSize: 12 }}
                >
                  {STEP_UNITS.map((unit) => (
                    <MenuItem key={unit.id} value={unit.id} sx={{ fontSize: 12 }}>
                      {unit.label}
                    </MenuItem>
                  ))}
                </Select>
              </Stack>
            )
          })}
          <TextField
            size="small"
            type="datetime-local"
            label="Auto-pause"
            value={autoPauseAt}
            onChange={(event) => setAutoPauseAt(event.target.value)}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: {
                min: toLocalInput(range.startMs),
                max: toLocalInput(range.endMs),
              },
            }}
            fullWidth
            sx={{ '& .MuiInputBase-root': { height: 32, fontSize: 12 } }}
          />
        </Stack>
      </Popover>
    </>
  )
}
