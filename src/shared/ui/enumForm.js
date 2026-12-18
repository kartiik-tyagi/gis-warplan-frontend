import { formError, requiredError } from '../lib/formErrors'
import { titleCase } from '../lib/titleCase'

/**
 * Shared enum write helpers — same rules for Enum Management and dropdown "Add…".
 * List meta comes from GET /enums: { key, label, sideSpecific, attributes: [{ key, type, required }] }.
 */

export function attrLabel(key) {
  if (key === 'allowedRoleIds') return 'Allowed Roles'
  if (key === 'latitude') return 'Latitude'
  if (key === 'longitude') return 'Longitude'
  if (key === 'location_name' || key === 'locationName') return 'Location Name'
  return titleCase(key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' '))
}

export function emptyAttr(attr) {
  if (attr.type === 'roleIds') return []
  if (attr.type === 'boolean') return false
  return ''
}

export function attrFromRow(attr, row) {
  const raw = row?.[attr.key]
  if (attr.type === 'roleIds') return Array.isArray(raw) ? raw : []
  if (attr.type === 'boolean') return Boolean(raw)
  return raw == null ? '' : String(raw)
}

/** Defaults for a new row: roleIds → every role so the value is usable until restricted. */
export function initialAttrs(attributes, { roles = [] } = {}) {
  const initial = {}
  ;(attributes || []).forEach((attr) => {
    if (attr.type === 'roleIds') {
      initial[attr.key] = roles.map((role) => role.id).filter((id) => id != null)
    } else {
      initial[attr.key] = emptyAttr(attr)
    }
  })
  return initial
}

/**
 * Validate label / side / attributes. Returns `{ errors, body }`.
 * `body` is ready for POST/PUT when `errors` is empty.
 */
export function validateEnumWrite({
  label,
  active = true,
  sideId,
  attrs = {},
  sideSpecific = false,
  attributes = [],
}) {
  const errors = {}
  const trimmed = String(label ?? '').trim()
  if (!trimmed) errors.label = requiredError('Label')
  else if (trimmed.length > 120) errors.label = formError('Use at most 120 characters.')

  if (sideSpecific && !sideId) errors.sideId = requiredError('Side')

  const extra = {}
  attributes.forEach((attr) => {
    const raw = attrs[attr.key]
    if (attr.type === 'roleIds') {
      const ids = Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isFinite(n)) : []
      if (attr.required && !ids.length) errors[attr.key] = formError('Choose at least one role.')
      extra[attr.key] = ids
    } else if (attr.type === 'number') {
      const text = String(raw ?? '').trim()
      if (!text) {
        if (attr.required) errors[attr.key] = requiredError(attrLabel(attr.key))
        extra[attr.key] = null
      } else {
        const value = Number(text)
        if (!Number.isFinite(value)) errors[attr.key] = formError('Enter a number.')
        else if (attr.key === 'latitude' && (value < -90 || value > 90)) errors[attr.key] = formError('Use a value from -90 to 90.')
        else if (attr.key === 'longitude' && (value < -180 || value > 180)) errors[attr.key] = formError('Use a value from -180 to 180.')
        else extra[attr.key] = value
      }
    } else if (attr.type === 'boolean') {
      extra[attr.key] = Boolean(raw)
    } else {
      const text = String(raw ?? '').trim()
      if (attr.required && !text) errors[attr.key] = requiredError(attrLabel(attr.key))
      extra[attr.key] = text || null
    }
  })

  const body = { label: trimmed, active: Boolean(active), ...extra }
  if (sideSpecific) body.sideId = Number(sideId)
  return { errors, body }
}

export function needsRoles(attributes) {
  return (attributes || []).some((attr) => attr.type === 'roleIds')
}
