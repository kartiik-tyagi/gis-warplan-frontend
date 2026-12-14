import { Box, Typography } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { titleCase } from '../lib/titleCase'
import { IconAction } from './IconAction'

/** Title for a create or edit form: "Create Side" / "Edit Side". */
export function formModeTitle(entity, isNew) {
  const name = titleCase(String(entity || '').trim() || 'Record')
  return isNew ? `Create ${name}` : `Edit ${name}`
}

export function StickyBack({ onClick, disabled = false, title }) {
  return (
    <Box
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 2,
        py: 0.5,
        bgcolor: 'background.paper',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minWidth: 0,
      }}
    >
      <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={onClick} disabled={disabled} />
      {title ? (
        <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700, minWidth: 0 }}>
          {titleCase(title)}
        </Typography>
      ) : null}
    </Box>
  )
}
