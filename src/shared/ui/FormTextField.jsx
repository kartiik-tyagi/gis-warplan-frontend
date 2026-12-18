import { TextField } from '@mui/material'
import { titleCase } from '../lib/titleCase'

/** Text field whose label follows the application Title Case rule. */
export function FormTextField({ label, error, helperText, fieldError, required, slotProps, inputProps, ...rest }) {
  const message = fieldError || helperText
  return (
    <TextField
      size="small"
      required={required}
      label={typeof label === 'string' ? titleCase(label) : label}
      error={Boolean(fieldError) || Boolean(error)}
      helperText={message ? titleCase(message) : undefined}
      {...rest}
      slotProps={{
        ...slotProps,
        htmlInput: {
          ...inputProps,
          ...slotProps?.htmlInput,
          // Keep the required asterisk, but let submit show every field error together.
          required: false,
        },
      }}
    />
  )
}
