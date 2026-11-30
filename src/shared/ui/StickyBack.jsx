import { Box } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { IconAction } from './IconAction'

export function StickyBack({ onClick, disabled = false }) {
  return (
    <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
      <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={onClick} disabled={disabled} />
    </Box>
  )
}
