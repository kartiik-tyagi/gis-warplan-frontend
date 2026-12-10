import { Box, IconButton, Tooltip, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { PanelBody } from './workbench/Panels'

const TITLES = {
  filters: 'Map Filters',
  draw: 'Drawing Tools',
  orbat: 'ORBAT',
  'scenario-admin': 'Scenario Management',
  'game-admin': 'Game',
}

const PLACES = [
  { edge: 'start', label: 'Dock left' },
  { edge: 'bottom', label: 'Dock bottom' },
  { edge: 'end', label: 'Dock right' },
]

function DockPlaceIcon({ edge }) {
  const bar = edge === 'bottom'
    ? { x: 3, y: 13.5, width: 18, height: 7.5 }
    : edge === 'start'
      ? { x: 3, y: 3, width: 7.5, height: 18 }
      : { x: 13.5, y: 3, width: 7.5, height: 18 }
  return (
    <Box component="svg" viewBox="0 0 24 24" aria-hidden="true" sx={{ width: 18, height: 18, display: 'block' }}>
      <rect x="3" y="3" width="18" height="18" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x={bar.x} y={bar.y} width={bar.width} height={bar.height} fill="currentColor" />
    </Box>
  )
}

export function ToolPanel({ panel, onClose, edge = 'end', onEdgeChange }) {
  if (!panel) return null

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        color: 'text.primary',
      }}
    >
      <Box
        sx={{
          minHeight: 36,
          height: 36,
          px: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          flexShrink: 0,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Typography variant="subtitle2" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 650, lineHeight: 1.2 }}>
          {TITLES[panel] || 'Panel'}
        </Typography>
        <Box role="group" aria-label="Dock position" sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          {PLACES.map((place) => {
            const selected = edge === place.edge
            return (
              <Tooltip key={place.edge} title={place.label}>
                <IconButton
                  size="small"
                  aria-label={place.label}
                  aria-pressed={selected}
                  color={selected ? 'primary' : 'default'}
                  onClick={() => onEdgeChange?.(place.edge)}
                  sx={{ width: 28, height: 28 }}
                >
                  <DockPlaceIcon edge={place.edge} />
                </IconButton>
              </Tooltip>
            )
          })}
        </Box>
        <IconButton aria-label="Close panel" onClick={onClose} size="small">
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: panel === 'filters' ? 'hidden' : 'auto',
          display: 'flex',
          flexDirection: 'column',
          px: 1,
          py: 1,
        }}
      >
        <PanelBody panel={panel} />
      </Box>
    </Box>
  )
}
