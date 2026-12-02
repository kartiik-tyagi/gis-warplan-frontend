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
