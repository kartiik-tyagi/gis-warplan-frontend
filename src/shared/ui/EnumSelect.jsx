import { SearchSelect } from './SearchSelect'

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
 * Enum dropdown rendered with the shared searchable dropdown.
 * A create entry, when allowed, uses the shared "Create…" action.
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
  createLabel = 'Create…',
}) {
  return (
    <SearchSelect
      id={id}
      size={size}
      fullWidth={fullWidth}
      label={label}
      options={options}
      value={value ?? ''}
      onChange={onChange}
      getOptionLabel={getOptionLabel}
      getOptionValue={getOptionValue}
      required={required}
      disabled={disabled}
      error={error}
      helperText={helperText}
      clearLabel={clearLabel && !required ? clearLabel : undefined}
      action={onCreate ? { label: createLabel === 'Add…' ? 'Create…' : createLabel, onSelect: onCreate } : undefined}
    />
  )
}
