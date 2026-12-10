import { useRef, useState } from 'react'
import { Box, useMediaQuery } from '@mui/material'
import { create } from 'zustand'
import { useTheme } from '@mui/material/styles'
import { useLocationPick } from '../map/useLocationPick'
import { ToolPanel } from './ToolPanel'

const EDGE_KEY = 'gis-warplan.dock-edge'
const SPAN_WIDTH_KEY = 'gis-warplan.dock-span'
const SPAN_HEIGHT_KEY = 'gis-warplan.dock-span-y'
const WIDE = new Set(['orbat', 'scenario-admin', 'game-admin', 'filters'])

function dockWidth(panel) {
  if (panel === 'orbat') return 'clamp(9rem, 23vw, 28rem)'
  if (panel === 'filters') return 'clamp(16rem, 32vw, 28rem)'
  if (WIDE.has(panel)) return 'min(720px, 58vw)'
  return 340
}

/** Phone stack: the dock is the main surface, so it can take most of the screen. */
function dockHeight(panel) {
  if (panel === 'orbat') return 'clamp(16rem, 68vh, 80vh)'
  if (panel === 'filters') return 'clamp(16rem, 62vh, 70vh)'
  if (WIDE.has(panel)) return 'min(55vh, 480px)'
  return 'min(42vh, 300px)'
}

/** Desktop bottom: leave the map in view until the user drags the dock taller. */
function bottomDockHeight(panel) {
  if (panel === 'orbat' || panel === 'filters') return 'clamp(12rem, 36vh, 42vh)'
  if (WIDE.has(panel)) return 'min(40vh, 380px)'
  return 'min(34vh, 300px)'
}

function readSpan(key) {
  try {
    const value = Number(sessionStorage.getItem(key))
    return Number.isFinite(value) && value >= 160 ? value : null
  } catch {
    return null
  }
}

function writeSpan(key, value) {
  try {
    sessionStorage.setItem(key, String(value))
  } catch {
    /* storage unavailable */
  }
}

/** Saved dock side. `end` is the right edge and the default. */
export const useDockPlacement = create(() => ({ edge: 'end' }))

export function readDockEdge() {
  try {
    const value = localStorage.getItem(EDGE_KEY)
    if (value === 'start' || value === 'end' || value === 'bottom') return value
  } catch {
    /* storage unavailable */
  }
  return 'end'
}

export function writeDockEdge(edge) {
  try {
    localStorage.setItem(EDGE_KEY, edge)
  } catch {
    /* storage unavailable */
  }
  useDockPlacement.setState({ edge })
}

useDockPlacement.setState({ edge: readDockEdge() })

/** Every dock in this layout can be dragged wider or taller. The size is kept for the session. */
export function ToolDock({ panel, onClose, edge = 'end', onEdgeChange, sx }) {
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('md'))
  const picking = useLocationPick((state) => state.armed)
  const box = useRef(null)
  const [widthSpan, setWidthSpan] = useState(() => readSpan(SPAN_WIDTH_KEY))
  const [heightSpan, setHeightSpan] = useState(() => readSpan(SPAN_HEIGHT_KEY))

  if (!panel) return null

  const bottom = edge === 'bottom'
  const verticalResize = bottom || narrow

  const drag = (event) => {
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const narrowNow = window.innerWidth < theme.breakpoints.values.md
    const vertical = edge === 'bottom' || narrowNow
    const start = vertical ? event.clientY : event.clientX
    const startSize = vertical ? box.current.offsetHeight : box.current.offsetWidth
    const move = (nextEvent) => {
      const point = vertical ? nextEvent.clientY : nextEvent.clientX
      const delta = vertical || edge === 'end' ? start - point : point - start
      const room = box.current.parentElement?.clientHeight || window.innerHeight
      const limit = vertical ? Math.min(room * 0.8, Math.max(180, room - 160)) : window.innerWidth * 0.75
      const floor = vertical ? 160 : 300
      const next = Math.round(Math.min(Math.max(startSize + delta, floor), Math.max(floor, limit)))
      if (vertical) {
        setHeightSpan(next)
        writeSpan(SPAN_HEIGHT_KEY, next)
      } else {
        setWidthSpan(next)
        writeSpan(SPAN_WIDTH_KEY, next)
      }
    }
    const up = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
  }

  const sideWidth = widthSpan ?? dockWidth(panel)

  return (
    <Box
      ref={box}
      sx={{
        width: bottom ? '100%' : { xs: '100%', md: sideWidth },
        height: bottom
          ? { xs: heightSpan ?? dockHeight(panel), md: heightSpan ?? bottomDockHeight(panel) }
          : { xs: heightSpan ?? dockHeight(panel), md: '100%' },
        maxHeight: bottom ? { xs: '80vh', md: 'calc(100% - 12rem)' } : { xs: '80vh', md: 'none' },
        flexShrink: 0,
        minHeight: 0,
        minWidth: 0,
        display: picking ? 'none' : 'flex',
        overflow: 'hidden',
        bgcolor: 'background.paper',
        borderColor: 'divider',
        borderTop: bottom ? 1 : { xs: 1, md: 0 },
        borderLeft: !bottom && edge === 'end' ? { xs: 0, md: 1 } : 0,
        borderRight: !bottom && edge === 'start' ? { xs: 0, md: 1 } : 0,
        boxShadow: { xs: 8, md: 0 },
        position: 'relative',
        zIndex: { xs: 3, md: 1 },
        ...sx,
      }}
    >
      <Box
        role="separator"
        aria-orientation={verticalResize ? 'horizontal' : 'vertical'}
        aria-label="Resize panel"
        onPointerDown={drag}
        sx={{
          position: 'absolute',
          zIndex: 2,
          touchAction: 'none',
          ...(bottom
            ? { top: 0, left: 0, right: 0, height: 8, cursor: 'ns-resize' }
            : {
                top: 0,
                bottom: { xs: 'auto', md: 0 },
                height: { xs: 8, md: 'auto' },
                width: { xs: 'auto', md: 8 },
                cursor: { xs: 'ns-resize', md: 'ew-resize' },
                left: edge === 'end' ? 0 : { xs: 0, md: 'auto' },
                right: edge === 'start' ? 0 : { xs: 0, md: 'auto' },
              }),
          '&:hover, &:active': { bgcolor: 'primary.main', opacity: 0.35 },
        }}
      />
      <ToolPanel panel={panel} onClose={onClose} edge={edge} onEdgeChange={onEdgeChange} />
    </Box>
  )
}
