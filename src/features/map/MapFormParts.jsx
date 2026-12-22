import { Box, FormControlLabel, Switch, TextField, Typography } from '@mui/material'
import { titleCase } from '../../shared/lib/titleCase'

export const toNumber = (value) => (value === '' || value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value))

export function Field({ name, label, form, errors, onChange, helperText, ...rest }) {
  return (
    <TextField
      size="small"
      fullWidth
      label={typeof label === 'string' ? titleCase(label) : label}
      value={form[name] ?? ''}
      onChange={(event) => onChange(name, event.target.value)}
      error={Boolean(errors[name])}
      helperText={errors[name] ? titleCase(errors[name]) : (helperText ? titleCase(helperText) : undefined)}
      {...rest}
    />
  )
}

export function Flag({ name, label, form, onChange }) {
  return (
    <FormControlLabel
      label={<Typography variant="body2">{typeof label === 'string' ? titleCase(label) : label}</Typography>}
      control={<Switch size="small" checked={Boolean(form[name])} onChange={(event) => onChange(name, event.target.checked)} />}
      sx={{ mr: 2, ml: 0 }}
    />
  )
}

/** Equal-width cells sized by the panel, not the window: two per row, `wide` per row once the panel is wide. */
export function FieldGrid({ wide = 4, children }) {
  return (
    <Box sx={{ containerType: 'inline-size', width: '100%', minWidth: 0 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 1.5,
          alignItems: 'start',
          width: '100%',
          '& > *': { width: '100%', minWidth: 0, maxWidth: '100%' },
          '@container (max-width: 22rem)': { gridTemplateColumns: 'minmax(0, 1fr)' },
          '@container (min-width: 44rem)': { gridTemplateColumns: `repeat(${wide}, minmax(0, 1fr))` },
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

export function SectionLabel({ children }) {
  return (
    <Typography
      variant="overline"
      color="text.secondary"
      sx={{ letterSpacing: '0.1em', display: 'block', mb: 1, mt: 0.5 }}
    >
      {children}
    </Typography>
  )
}

/** Same switches, same order, on the layer editor, the group editor and Import. */
export const DISPLAY_FLAGS = [['defaultVisible', 'Visible By Default'], ['active', 'Active'], ['transparent', 'Transparent'], ['baseLayer', 'Base Layer']]
