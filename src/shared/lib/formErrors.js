import { titleCase } from './titleCase'

/** Shared submit message. Labels and this line use Title Case. */
export const FORM_FIX_MESSAGE = titleCase('Fix the highlighted fields before saving.')

export function formError(text) {
  return titleCase(String(text ?? '').trim())
}

export function requiredError(label) {
  return formError(`${label} is required.`)
}

export function hasFormErrors(errors) {
  return Boolean(errors && Object.keys(errors).length)
}

export function clearFieldError(errors, name) {
  if (!errors?.[name]) return errors
  const next = { ...errors }
  delete next[name]
  return next
}

export function firstFormError(errors) {
  const keys = Object.keys(errors || {})
  return keys.length ? errors[keys[0]] : ''
}
