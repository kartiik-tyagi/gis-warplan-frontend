import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, ButtonBase, IconButton } from '@mui/material'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { titleCase } from '../lib/titleCase'

const ARROW = 28

const faceSx = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 0.75,
  px: 1.5,
  whiteSpace: 'nowrap',
  fontSize: '0.8125rem',
  letterSpacing: '-0.01em',
  lineHeight: 1,
}

/**
 * Category tabs that page by whole labels.
 * A label is never clipped, and selecting a tab that is already on screen does not move the row.
 */
export function PagedTabBar({ tabs = [], value, onChange, height = 40, divider = true, preserveLabelCase = false }) {
  const tabLabel = (label) => (preserveLabelCase || typeof label !== 'string' ? label : titleCase(label))
  const containerRef = useRef(null)
  const measureRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [widths, setWidths] = useState([])
  const [start, setStart] = useState(0)

  const signature = tabs.map((tab) => `${tab.id}:${tab.label}`).join('|')

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const root = measureRef.current
    if (!root) return undefined
    const read = () => {
      setWidths([...root.children].map((node) => Math.ceil(node.getBoundingClientRect().width)))
    }
    read()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    observer?.observe(root)
    return () => observer?.disconnect()
  }, [signature])

  const total = widths.reduce((sum, item) => sum + item, 0)
  const needsArrows = width > 0 && widths.length === tabs.length && total > width
  const available = Math.max(0, width - (needsArrows ? ARROW * 2 : 0))

  const visibleIndexes = useMemo(
    () => indexesThatFit(start, widths, available),
    [start, widths, available],
  )

  useEffect(() => {
    if (!widths.length || widths.length !== tabs.length || available <= 0) return
    const active = tabs.findIndex((tab) => tab.id === value)
    setStart((prev) => reveal(prev, active, widths, available))
  }, [value, available, signature, tabs, widths])

  const maxStart = Math.max(0, tabs.length - 1)

  return (
    <Box
      ref={containerRef}
      role="tablist"
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'stretch',
        flex: '1 1 auto',
        width: 'auto',
        minWidth: 0,
        height,
        borderBottom: divider ? 1 : 0,
        borderColor: 'divider',
      }}
    >
      <Box
        ref={measureRef}
        aria-hidden
        sx={{
          position: 'absolute',
          visibility: 'hidden',
          pointerEvents: 'none',
          height: 0,
          overflow: 'hidden',
          display: 'flex',
        }}
      >
        {tabs.map((tab) => (
          <Box key={tab.id} component="span" sx={{ ...faceSx, height }}>
            {tabLabel(tab.label)}
            {tab.end || null}
          </Box>
        ))}
      </Box>

      {needsArrows ? (
        <IconButton
          size="small"
          aria-label="Previous tabs"
          disabled={start <= 0}
          onClick={() => setStart((current) => Math.max(0, current - 1))}
          sx={{ width: ARROW, height, borderRadius: 0, flexShrink: 0 }}
        >
          <ChevronLeftIcon fontSize="small" />
        </IconButton>
      ) : null}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'stretch' }}>
        {visibleIndexes.map((index) => {
          const tab = tabs[index]
          const active = tab.id === value
          return (
            <ButtonBase
              key={tab.id}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              sx={{
                ...faceSx,
                width: widths[index] || 'auto',
                flexShrink: 0,
                height,
                fontWeight: active ? 700 : 500,
                color: active ? 'primary.main' : 'text.secondary',
                borderBottom: 2,
                borderColor: active ? 'primary.main' : 'transparent',
                '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
              }}
            >
              {tabLabel(tab.label)}
              {tab.end || null}
            </ButtonBase>
          )
        })}
      </Box>

      {needsArrows ? (
        <IconButton
          size="small"
          aria-label="Next tabs"
          disabled={!canAdvance(start, widths, available, tabs.length)}
          onClick={() => setStart((current) => Math.min(maxStart, current + 1))}
          sx={{ width: ARROW, height, borderRadius: 0, flexShrink: 0 }}
        >
          <ChevronRightIcon fontSize="small" />
        </IconButton>
      ) : null}
    </Box>
  )
}

function indexesThatFit(start, widths, available) {
  if (!widths.length || available <= 0) return widths.length ? [Math.min(start, widths.length - 1)] : []
  const from = Math.min(Math.max(0, start), widths.length - 1)
  const indexes = []
  let used = 0
  for (let index = from; index < widths.length; index += 1) {
    const next = widths[index] || 0
    if (indexes.length && used + next > available) break
    indexes.push(index)
    used += next
  }
  return indexes.length ? indexes : [from]
}

function canAdvance(start, widths, available, count) {
  const shown = indexesThatFit(start, widths, available)
  return shown.length > 0 && shown[shown.length - 1] < count - 1
}

/** Move the window only when the selected tab is not already fully on screen. */
function reveal(start, active, widths, available) {
  if (active < 0) return start
  const shown = indexesThatFit(start, widths, available)
  if (shown.includes(active)) return start
  if (active < start) return active
  let next = active
  while (next > 0 && indexesThatFit(next - 1, widths, available).includes(active)) next -= 1
  return next
}
