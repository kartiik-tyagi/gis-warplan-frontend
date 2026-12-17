import {
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material'
import { sortAlpha } from '../lib/alphaSort'
import { EMPTY_LIST } from '../lib/empty'
import { SearchSelect } from './SearchSelect'
import { attrLabel } from './enumForm'

const LOCATION_KEYS = new Set(['location_name', 'locationName', 'location'])
const COORD_KEYS = new Set(['latitude', 'longitude'])

/** Keep Location Name above Latitude / Longitude wherever both appear. */
function orderLocationAttrs(attributes) {
  const list = Array.isArray(attributes) ? [...attributes] : []
  const location = list.filter((attr) => LOCATION_KEYS.has(attr.key))
  const coords = list.filter((attr) => COORD_KEYS.has(attr.key))
  const rest = list.filter((attr) => !LOCATION_KEYS.has(attr.key) && !COORD_KEYS.has(attr.key))
  const lat = coords.filter((attr) => attr.key === 'latitude')
  const lon = coords.filter((attr) => attr.key === 'longitude')
  const otherCoords = coords.filter((attr) => attr.key !== 'latitude' && attr.key !== 'longitude')
  return [...rest, ...location, ...lat, ...lon, ...otherCoords]
}

/**
 * Fields for creating/editing one enum row from list meta.
 * Used by Enum Management and by dropdown "Add…" dialogs.
 */
export function EnumValueFields({
  meta,
  label,
  onLabelChange,
  sideId,
  onSideChange,
  sides = EMPTY_LIST,
  sideLocked = false,
  attrs = {},
  onAttrChange,
  roles = EMPTY_LIST,
  active,
  onActiveChange,
  showActive = false,
  errors = {},
  disabled = false,
  dense = false,
}) {
  const attributes = orderLocationAttrs(meta?.attributes || EMPTY_LIST)
  const size = dense ? 'small' : 'medium'
  const gap = dense ? 1.25 : 2

  return (
    <Stack spacing={gap} sx={{ pt: dense ? 0.5 : 0 }}>
      <TextField
        autoFocus
        label="Label"
        value={label}
        onChange={(event) => onLabelChange?.(event.target.value)}
        disabled={disabled}
        required
        fullWidth
        size={size}
        margin={dense ? 'dense' : 'none'}
        error={Boolean(errors.label)}
        helperText={errors.label || ' '}
      />
      {meta?.sideSpecific && !sideLocked ? (
        <TextField
          select
          label="Side"
          value={sideId || ''}
          onChange={(event) => onSideChange?.(event.target.value)}
          disabled={disabled}
          required
          fullWidth
          size={size}
          margin={dense ? 'dense' : 'none'}
          error={Boolean(errors.sideId)}
          helperText={errors.sideId || ' '}
        >
          {sortAlpha(sides, (side) => side.name).map((side) => (
            <MenuItem key={side.id} value={String(side.id)}>
              {side.name}
            </MenuItem>
          ))}
        </TextField>
      ) : null}
      {attributes.map((attr) => {
        const title = attrLabel(attr.key)
        if (attr.type === 'roleIds') {
          return (
            <SearchSelect
              key={attr.key}
              multiple
              size={size}
              label={title}
              options={roles}
              value={attrs[attr.key] || []}
              onChange={(value) => onAttrChange?.(attr.key, value)}
              getOptionLabel={(role) => role.name}
              getOptionValue={(role) => role.id}
              required={attr.required}
              disabled={disabled}
              error={Boolean(errors[attr.key])}
              helperText={errors[attr.key] || undefined}
            />
          )
        }
        if (attr.type === 'boolean') {
          return (
            <FormControlLabel
              key={attr.key}
              control={(
                <Checkbox
                  checked={Boolean(attrs[attr.key])}
                  onChange={(event) => onAttrChange?.(attr.key, event.target.checked)}
                  disabled={disabled}
                />
              )}
              label={title}
            />
          )
        }
        return (
          <TextField
            key={attr.key}
            label={title}
            value={attrs[attr.key] ?? ''}
            onChange={(event) => onAttrChange?.(attr.key, event.target.value)}
            disabled={disabled}
            required={attr.required}
            fullWidth
            size={size}
            margin={dense ? 'dense' : 'none'}
            type={attr.type === 'number' ? 'number' : 'text'}
            slotProps={attr.type === 'number' ? { htmlInput: { step: 'any' } } : undefined}
            error={Boolean(errors[attr.key])}
            helperText={errors[attr.key] || ' '}
          />
        )
      })}
      {showActive ? (
        <FormControlLabel
          control={(
            <Checkbox
              checked={Boolean(active)}
              onChange={(event) => onActiveChange?.(event.target.checked)}
              disabled={disabled}
            />
          )}
          label="Available as a choice"
        />
      ) : null}
    </Stack>
  )
}
