import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Box, ButtonBase, IconButton, Tooltip } from '@mui/material'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { SECTION_ROUTE, sectionFromPath } from '../../shared/auth/access'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { titleCase } from '../../shared/lib/titleCase'
import { headingBandColor } from '../../shared/ui/HeadingRow'
import { scrollbarSx } from '../../shared/ui/scrollbar'
import { useSessionStore } from '../session/useSessionStore'

const MIN_TAB_WIDTH = 132

function PagedTabs({ siblings, currentId, onSelect }) {
  const containerRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [start, setStart] = useState(0)

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const needsArrows = width > 0 && siblings.length * MIN_TAB_WIDTH > width
  const arrowSpace = needsArrows ? 64 : 0
  const usable = Math.max(0, width - arrowSpace)
  const visibleCount = width > 0
    ? Math.max(1, Math.min(siblings.length, Math.floor(usable / MIN_TAB_WIDTH)))
    : Math.min(siblings.length, 2)

  const maxStart = Math.max(0, siblings.length - visibleCount)

  useEffect(() => {
    const activeIndex = siblings.findIndex((s) => s.id === currentId)
    setStart((prev) => {
      const clamped = Math.min(prev, maxStart)
      if (activeIndex < 0) return clamped
      if (activeIndex < clamped) return activeIndex
      if (activeIndex >= clamped + visibleCount) return Math.min(maxStart, activeIndex - visibleCount + 1)
      return clamped
    })
  }, [currentId, siblings, visibleCount, maxStart])

  const shown = siblings.slice(start, start + visibleCount)

  return (
    <Box
      ref={containerRef}
      role="tablist"
      sx={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'stretch',
        height: 36,
      }}
    >
      {needsArrows ? (
        <IconButton
          size="small"
          aria-label="Previous tabs"
          disabled={start <= 0}
          onClick={() => setStart((s) => Math.max(0, s - 1))}
          sx={{ width: 28, height: 36, borderRadius: 0, flexShrink: 0 }}
        >
          <ChevronLeftIcon fontSize="small" />
        </IconButton>
      ) : null}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'stretch' }}>
        {shown.map((section) => {
          const active = section.id === currentId
          const label = titleCase(section.label)
          return (
            <Tooltip key={section.id} title={label} enterDelay={500}>
              <ButtonBase
                role="tab"
                aria-selected={active}
                onClick={() => onSelect(section.id)}
                sx={{
                  flex: 1,
                  minWidth: 0,
                  px: 1.25,
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.8125rem',
                  fontWeight: active ? 700 : 500,
                  letterSpacing: '-0.01em',
                  color: active ? 'primary.main' : 'text.secondary',
                  borderBottom: 2,
                  borderColor: active ? 'primary.main' : 'transparent',
                  transition: 'color 120ms ease, border-color 120ms ease, background-color 120ms ease',
                  '&:hover': {
                    color: 'text.primary',
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <Box
                  component="span"
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </Box>
              </ButtonBase>
            </Tooltip>
          )
        })}
      </Box>

      {needsArrows ? (
        <IconButton
          size="small"
          aria-label="Next tabs"
          disabled={start >= maxStart}
          onClick={() => setStart((s) => Math.min(maxStart, s + 1))}
          sx={{ width: 28, height: 36, borderRadius: 0, flexShrink: 0 }}
        >
          <ChevronRightIcon fontSize="small" />
        </IconButton>
      ) : null}
    </Box>
  )
}

/** Scrollable page body inside the work window. The map stays mounted behind it. */
export function ExerciseLayout({ actions, children, hideHeader = false }) {
  const refresh = useSessionStore((state) => state.refresh)
  const sections = useSessionStore((state) => state.session?.sections ?? EMPTY_LIST)
  const location = useLocation()
  const navigate = useNavigate()
  const current = sectionFromPath(location.pathname)

  useEffect(() => {
    refresh().catch(() => {})
  }, [refresh])

  const siblings = useMemo(() => {
    if (!current) return EMPTY_LIST
    const self = sections.find((section) => section.id === current.id)
    if (!self?.kicker) return EMPTY_LIST
    return sections.filter((section) => section.kicker === self.kicker && SECTION_ROUTE[section.id])
  }, [current, sections])

  const showTabs = siblings.length > 1
  const showHeader = !hideHeader && (showTabs || Boolean(actions))

  return (
    <Box
      sx={{
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        color: 'text.primary',
      }}
    >
      {showHeader ? (
        <Box
          sx={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            px: showTabs ? 0.5 : { xs: 1.5, sm: 2 },
            py: showTabs ? 0 : 0.5,
            borderBottom: 1,
            borderColor: 'divider',
            bgcolor: headingBandColor,
            minHeight: 36,
            zIndex: 5,
          }}
        >
          {showTabs ? (
            <PagedTabs
              siblings={siblings}
              currentId={current?.id || ''}
              onSelect={(id) => {
                const route = SECTION_ROUTE[id]
                if (route) navigate(route)
              }}
            />
          ) : (
            <Box sx={{ flex: 1, minWidth: 0 }} />
          )}
          {actions ? (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, pr: showTabs ? 1 : 0 }}>
              {actions}
            </Box>
          ) : null}
        </Box>
      ) : null}
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', ...scrollbarSx }}>
        <Box sx={{ maxWidth: 1100, mx: 'auto', px: { xs: 2, sm: 3 }, py: 1.5 }}>
          {children}
        </Box>
      </Box>
    </Box>
  )
}
