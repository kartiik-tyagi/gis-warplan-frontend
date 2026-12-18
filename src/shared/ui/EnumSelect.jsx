import { FormControl, FormHelperText, InputLabel, MenuItem, Select } from '@mui/material'
import { sortAlpha } from '../lib/alphaSort'
import { titleCase } from '../lib/titleCase'

function defaultLabel(option) {
  if (option == null) return ''
  if (typeof option === 'string' || typeof option === 'number') return String(option)
  return option.label ?? option.name ?? String(option.id ?? option.code ?? '')
}

function defaultValue(option) {
  if (option == null) return ''
  if (typeof option === 'string' || typeof option === 'number') return option
  return option.id ?? option.code ?? option.value ?? ''
}

/**
 * Compact Select for short closed lists (enums). Prefer over SearchSelect when ≤12 options.
 */
export function EnumSelect({
  label,
  options = [],
  value,
  onChange,
  getOptionLabel = defaultLabel,
  getOptionValue = defaultValue,
  required = false,
  disabled = false,
  error = false,
  helperText,
  size = 'small',
  fullWidth = true,
  clearLabel,
  id,
  onCreate,
  createLabel = 'Add…',
}) {
  const titled = typeof label === 'string' ? titleCase(label) : label
  const fieldId = id || `enum-${String(titled || 'field').toLowerCase().replace(/\s+/g, '-')}`
  const ordered = sortAlpha(options, (option) => getOptionLabel(option))
  const matched = ordered.find((option) => String(getOptionValue(option) ?? '') === String(value ?? ''))
  const current = matched !== undefined ? getOptionValue(matched) : ''
  return (
    <FormControl size={size} fullWidth={fullWidth} required={required} disabled={disabled} error={error}>
      <InputLabel id={`${fieldId}-label`}>{titled}</InputLabel>
      <Select
        labelId={`${fieldId}-label`}
        id={fieldId}
        label={titled}
        value={current}
        onChange={(event) => {
          if (event.target.value === '__add__') {
            onCreate?.()
            return
          }
          onChange(event.target.value)
        }}
      >
        {clearLabel && !required ? (
          <MenuItem value="">
            <em>{clearLabel}</em>
          </MenuItem>
        ) : null}
        {ordered.map((option) => {
          const code = getOptionValue(option)
          return (
            <MenuItem key={String(code)} value={code}>
              {getOptionLabel(option)}
            </MenuItem>
          )
        })}
        {onCreate ? <MenuItem value="__add__">{createLabel}</MenuItem> : null}
      </Select>
      {helperText ? <FormHelperText>{titleCase(helperText)}</FormHelperText> : null}
    </FormControl>
  )
}
