/** Case-insensitive A to Z, with numbers in numeric order. */
export function alphaCompare(left, right) {
  return String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true, sensitivity: 'base' })
}

export function alphaLabel(row) {
  if (row == null) return ''
  if (typeof row === 'string' || typeof row === 'number') return String(row)
  return String(row.label ?? row.name ?? row.title ?? row.code ?? '')
}

/** Copy sorted A to Z by label, name, title, or code. */
export function sortAlpha(rows, labelOf = alphaLabel) {
  return [...(rows || [])].sort((left, right) => alphaCompare(labelOf(left), labelOf(right)))
}
