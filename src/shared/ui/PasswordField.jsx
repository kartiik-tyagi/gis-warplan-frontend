import { FormTextField } from './FormTextField'

export function PasswordField({ value, onChange, fieldError }) {
  return (
    <FormTextField
      required
      fullWidth
      type="password"
      label="Password"
      value={value}
      autoComplete="current-password"
      onChange={(event) => onChange(event.target.value)}
      fieldError={fieldError}
    />
  )
}
