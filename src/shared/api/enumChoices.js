import { get, post } from './http'

/**
 * Lists whose rows belong to a country side. Must match EnumCatalog side() lists.
 * A plain list rejects a side. A side list requires one.
 */
const SIDE_ENUMS = new Set(['land-unit', 'absb-unit-level'])

export function enumUsesSide(listKey) {
  return SIDE_ENUMS.has(listKey)
}

/** Same rules as the backend enum code: uppercase, non-alphanumerics become underscores, max 40. */
export function enumCodeOf(label) {
  let code = String(label ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  if (code.length > 40) code = code.slice(0, 40).replace(/_+$/g, '')
  return code
}

function sideQuery(listKey, sideId) {
  if (!enumUsesSide(listKey)) return undefined
  if (!sideId) throw new Error('Choose a side.')
  return { sideId }
}

/** Active choices. Side lists are limited to sideId. Plain lists ignore sideId. */
export async function listEnumChoices(listKey, sideId) {
  const rows = await get(`/enums/${listKey}/choices`, sideQuery(listKey, sideId))
  if (!Array.isArray(rows)) return []
  return rows.map((row) => ({ code: row.code, label: row.label || row.code, sideId: row.sideId ?? null }))
}

/**
 * Create an active enum value. The caller must already have Manage enums.
 * Side lists store the value on sideId. Plain lists store no side.
 * Returns `{ code, label, sideId }`.
 */
export async function createEnumChoice(listKey, label, sideId) {
  const trimmed = String(label ?? '').trim()
  if (!trimmed) throw new Error('Enter a name.')
  const code = enumCodeOf(trimmed)
  if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(code)) {
    throw new Error('That name cannot be used as a code. Start it with a letter.')
  }
  const storedSide = enumUsesSide(listKey) ? Number(sideId) : null
  if (enumUsesSide(listKey) && !storedSide) throw new Error('Choose a side.')
  const saved = await post(`/enums/${listKey}`, {
    code,
    label: trimmed,
    sortOrder: 0,
    active: true,
    sideId: storedSide,
  })
  return { code: saved?.code || code, label: saved?.label || trimmed, sideId: saved?.sideId ?? storedSide }
}
