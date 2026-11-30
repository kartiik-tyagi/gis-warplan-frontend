/** Shared helpers for Standard Data (Air / Land / Naval / Arsenal) forms. */

export function numOrEmpty(value) {
  if (value === '' || value == null) return ''
  return String(value)
}

export function parseNum(value) {
  if (value === '' || value == null) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Prefer EnumSelect when the closed list is this size or smaller. */
export const SHORT_ENUM_LIMIT = 12

export function isShortEnum(options = []) {
  return (options?.length || 0) > 0 && options.length <= SHORT_ENUM_LIMIT
}
