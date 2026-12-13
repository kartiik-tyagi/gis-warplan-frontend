import { Box, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material'

/**
 * "Select all" checkbox, a count of what is selected, and the actions that work on the selection.
 * Map Layers and Import share it so selecting looks and behaves the same on both.
 */
export function SelectionBar({
  checked,
  indeterminate = false,
  onToggle,
  disabled = false,
  selectLabel = 'Select all',
  summary,
  actions = null,
  sticky = true,
}) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        position: sticky ? 'sticky' : 'static',
        top: 0,
        zIndex: 3,
        py: 1,
        bgcolor: 'background.paper',
        borderBottom: 1,
        borderColor: 'divider',
        flexWrap: { xs: 'wrap', sm: 'nowrap' },
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexShrink: 0, minHeight: 32 }}>
        <FormControlLabel
          sx={{
            m: 0,
            height: 32,
            alignItems: 'center',
            '& .MuiCheckbox-root': { p: 0.5 },
            '& .MuiFormControlLabel-label': { lineHeight: '20px', pl: 0.25 },
          }}
          control={<Checkbox size="small" checked={checked} indeterminate={indeterminate} onChange={onToggle} disabled={disabled} />}
          label={<Typography variant="body2" component="span" noWrap>{selectLabel}</Typography>}
        />
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ whiteSpace: 'nowrap', lineHeight: '20px', display: 'inline-flex', alignItems: 'center', height: 32 }}
        >
          {summary}
        </Typography>
      </Stack>
      <Box sx={{ flex: 1, minWidth: 8 }} />
      {actions}
    </Stack>
  )
}
