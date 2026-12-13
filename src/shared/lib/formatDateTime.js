/**
 * datetime-local value (YYYY-MM-DDTHH:mm) from a LocalDateTime string.
 * Does not convert time zones — the API stores a wall clock.
 */
export function toDateTimeLocal(value) {
  if (value == null || value === '') return ''
  const text = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return text.slice(0, 16)
  return text.slice(0, 16)
}

/**
 * Wall-clock LocalDateTime for the API (YYYY-MM-DDTHH:mm:ss).
 * Does not convert to UTC.
 */
export function fromDateTimeLocal(value) {
  if (value == null || value === '') return null
  const text = String(value).trim()
  if (!text) return null
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return `${text}:00`
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) return text.slice(0, 19)
  return text
}

/**
 * Formats a date/timestamp as "dd/mm/yyyy HH:mm hrs" (24-hour clock).
 * Returns fallback (default '—') for null/invalid values.
 */
export function formatDateTime(value, fallback = '—') {
  if (value == null || value === '') return fallback
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (n) => String(n).padStart(2, '0')
  const dd = pad(date.getDate())
  const mm = pad(date.getMonth() + 1)
  const yyyy = date.getFullYear()
  const hh = pad(date.getHours())
  const min = pad(date.getMinutes())
  return `${dd}/${mm}/${yyyy} ${hh}:${min} hrs`
}
