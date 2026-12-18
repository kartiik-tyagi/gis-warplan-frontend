import { Alert } from '@mui/material'
import { FORM_FIX_MESSAGE, hasFormErrors } from '../lib/formErrors'

/** Banner shown after submit when one or more fields failed. */
export function FormErrorSummary({ errors, message }) {
  if (!hasFormErrors(errors) && !message) return null
  return (
    <Alert severity="error">
      {message || FORM_FIX_MESSAGE}
    </Alert>
  )
}
