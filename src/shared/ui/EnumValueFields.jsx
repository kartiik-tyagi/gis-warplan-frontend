import {
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { EMPTY_LIST } from '../lib/empty'
import { SearchSelect } from './SearchSelect'
import { attrLabel } from './enumForm'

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
  const attributes = meta?.attributes || EMPTY_LIST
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
      {meta?.sideSpecific ? (
        <TextField
          select
          label="Side"
          value={sideId || ''}
          onChange={(event) => onSideChange?.(event.target.value)}
          disabled={disabled || sideLocked}
          required
          fullWidth
          size={size}
          margin={dense ? 'dense' : 'none'}
          error={Boolean(errors.sideId)}
          helperText={errors.sideId || (sideLocked ? 'Taken from the page side.' : ' ')}
        >
          {sides.map((side) => (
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
              helperText={errors[attr.key] || 'Only people holding one of these roles can use this value.'}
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
        <>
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
          <Typography variant="caption" color="text.secondary">
            On, this choice appears in dropdowns. Off, it stays in Enum Management and is left out of those dropdowns.
          </Typography>
        </>
      ) : null}
    </Stack>
  )
}
