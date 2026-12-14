import { Box, IconButton, Tooltip } from '@mui/material'
import { titleCase } from '../lib/titleCase'

function toneOf(color) {
  if (color === 'error' || color === 'success' || color === 'warning' || color === 'info') return color
  return 'primary'
}

/** Icon-only action — filled like Save; label lives in tooltip / aria-label (title-cased). */
export function IconAction({
  label,
  icon,
  onClick,
  disabled = false,
  color = 'default',
  size = 'small',
  edge,
  variant: _variant = 'contained',
  type = 'button',
}) {
  const titled = titleCase(label)
  const tone = toneOf(color)
  return (
    <Tooltip title={titled}>
      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0 }}>
        <IconButton
          type={type}
          aria-label={titled}
          size={size}
          color={tone}
          edge={edge}
          disabled={disabled}
          onClick={onClick}
          sx={{
            bgcolor: `${tone}.main`,
            color: `${tone}.contrastText`,
            borderRadius: 1,
            '&:hover': { bgcolor: `${tone}.dark` },
            '&.Mui-disabled': { bgcolor: 'action.disabledBackground', color: 'action.disabled' },
          }}
        >
          {icon}
        </IconButton>
      </Box>
    </Tooltip>
  )
}
