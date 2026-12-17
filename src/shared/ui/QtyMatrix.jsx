import { Box, Stack, TextField, Typography } from '@mui/material'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { IconAction } from './IconAction'
import { sortAlpha } from '../lib/alphaSort'
import { numOrEmpty } from './stdForm'

/**
 * Dense label | qty rows for holdings / arm bases. Optional sticky save.
 * rows: [{ id, label, value }]
 */
export function QtyMatrix({
  title,
  rows = [],
  disabled = false,
  emptyLabel = 'No types yet.',
  onChange,
  onSave,
  saveLabel = 'Save',
  saveDisabled = false,
  min = 0,
  step = 1,
}) {
  return (
    <Stack spacing={1}>
      {title ? <Typography variant="overline">{title}</Typography> : null}
      {!rows.length ? (
        <Typography variant="body2" color="text.secondary">{emptyLabel}</Typography>
      ) : (
        <Stack spacing={0.5}>
          {sortAlpha(rows, (row) => row.label).map((row) => (
            <Box
              key={row.id}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 112px',
                gap: 1,
                alignItems: 'center',
              }}
            >
              <Typography variant="body2" noWrap title={row.label}>
                {row.label}
              </Typography>
              <TextField
                size="small"
                type="number"
                value={numOrEmpty(row.value)}
                disabled={disabled}
                inputProps={{ min: row.min != null ? row.min : min, step }}
                onChange={(event) => onChange?.(row.id, event.target.value)}
              />
            </Box>
          ))}
        </Stack>
      )}
      {onSave ? (
        <Box sx={{ position: 'sticky', bottom: 0, pt: 0.5, bgcolor: 'background.paper' }}>
          <IconAction
            label={saveLabel}
            icon={<SaveOutlinedIcon fontSize="small" />}
            variant="contained"
            disabled={disabled || saveDisabled}
            onClick={onSave}
          />
        </Box>
      ) : null}
    </Stack>
  )
}
