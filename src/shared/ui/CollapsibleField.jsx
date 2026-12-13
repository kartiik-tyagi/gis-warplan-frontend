import { useState } from 'react'
import { Box, Collapse, IconButton, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'

/** Bold caps heading with expand/collapse body — optional trailing actions on the header. */
export function CollapsibleField({ title, defaultOpen = true, children, error = false, actions = null, leading = null }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Box
      sx={{
        border: 1,
        borderColor: error ? 'error.main' : 'divider',
        borderRadius: 1.5,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          px: 1.25,
          py: 0.5,
          bgcolor: 'action.hover',
          color: 'text.primary',
          minHeight: 44,
        }}
      >
        {leading ? (
          <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }} onClick={(event) => event.stopPropagation()}>
            {leading}
          </Box>
        ) : null}
        <Box
          component="button"
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            border: 0,
            bgcolor: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
            textAlign: 'left',
            py: 0.5,
          }}
        >
          <IconButton size="small" tabIndex={-1} component="span" sx={{ p: 0.25, color: 'text.secondary' }}>
            {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
          <Typography
            component="span"
            sx={{
              flex: 1,
              fontWeight: 700,
              fontSize: '0.95rem',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              lineHeight: 1.3,
            }}
          >
            {title}
          </Typography>
        </Box>
        {actions ? (
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}
            onClick={(event) => event.stopPropagation()}
          >
            {actions}
          </Box>
        ) : null}
      </Box>
      <Collapse in={open} timeout="auto" unmountOnExit={false}>
        <Box sx={{ p: 1.5 }}>{children}</Box>
      </Collapse>
    </Box>
  )
}
