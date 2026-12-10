import { Box, IconButton, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { PanelBody } from './workbench/Panels'

const TITLES = {
  filters: 'Map Filters',
  draw: 'Drawing Tools',
  orbat: 'ORBAT',
  'scenario-admin': 'Scenario Management',
  'game-admin': 'Game',
}

export function ToolPanel({ panel, onClose }) {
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
        <Typography variant="subtitle2" noWrap sx={{ flex: 1, fontWeight: 650, lineHeight: 1.2 }}>
          {TITLES[panel] || 'Panel'}
        </Typography>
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
