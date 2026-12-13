/**
 * One stacking rule for Map Layers, Map Filters, the group editor and the map itself.
 * Lists are top-first: the first row draws on top of the rows below it.
 * A higher draw order number draws higher. Base layers always sit underneath everything else.
 */

function finiteOr(value, fallback) {
  const number = Number(value)
  return value !== null && value !== '' && Number.isFinite(number) ? number : fallback
}

export function isBase(item) {
  return Boolean(item?.base ?? item?.baseLayer)
}

function nameOf(item) {
  return String(item?.label || item?.code || '')
}

/** Comparator for top-first lists. `orderOf` picks the number when it is not `sortOrder`. */
export function compareDrawOrder(left, right, orderOf = (item) => item?.sortOrder) {
  const leftBase = isBase(left)
  if (leftBase !== isBase(right)) return leftBase ? 1 : -1
  const delta = finiteOr(orderOf(right), 0) - finiteOr(orderOf(left), 0)
  if (delta) return delta
  const byName = nameOf(left).localeCompare(nameOf(right), undefined, { numeric: true, sensitivity: 'base' })
  if (byName) return byName
  return String(left?.id ?? '').localeCompare(String(right?.id ?? ''), undefined, { numeric: true })
}

export function byDrawOrder(left, right) {
  return compareDrawOrder(left, right)
}

/**
 * Move one row of a top-first list up (delta -1) or down (delta 1).
 * Base rows stay below the rest, so a row never crosses into the other kind.
 * Returns the new list, or null when the row cannot move that way.
 */
export function moveRow(rows, index, delta) {
  const target = index + delta
  if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) return null
  if (isBase(rows[index]) !== isBase(rows[target])) return null
  const next = [...rows]
  const [row] = next.splice(index, 1)
  next.splice(target, 0, row)
  return next
}

export function canMove(rows, index, delta) {
  const target = index + delta
  if (target < 0 || target >= rows.length) return false
  return isBase(rows[index]) === isBase(rows[target])
}
