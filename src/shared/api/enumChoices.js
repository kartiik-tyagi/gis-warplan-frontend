import { get, post } from './http'

/**
 * Lists whose rows belong to a country side. Must match EnumCatalog side() lists.
 * A plain list rejects a side. A side list requires one.
 */
const SIDE_ENUMS = new Set([
  'land-unit',
  'absb-unit-level',
  'lrv-type',
  'lrv-base',
  'land-arm-type',
  'air-weapon-category',
  'land-weapon-category',
  'naval-weapon-category',
])

export function enumUsesSide(listKey) {
  return SIDE_ENUMS.has(listKey)
}

/** A to Z by label, ignoring case. */
export function sortEnumChoices(rows) {
  return [...(rows || [])].sort((a, b) =>
    String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base' }),
  )
}

function sideQuery(listKey, sideId) {
  if (!enumUsesSide(listKey)) return undefined
  if (!sideId) throw new Error('Choose a side.')
  return { sideId }
}

function mapChoice(row) {
  return {
    id: row.id,
    label: row.label || String(row.id ?? ''),
    sideId: row.sideId ?? null,
    allowedRoleIds: row.allowedRoleIds ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
  }
}

/** Active choices sorted A to Z. Side lists are limited to sideId. Plain lists ignore sideId. */
export async function listEnumChoices(listKey, sideId) {
  const rows = await get(`/enums/${listKey}/choices`, sideQuery(listKey, sideId))
  if (!Array.isArray(rows)) return []
  return sortEnumChoices(rows.map(mapChoice))
}

/**
 * Create an active enum value. The caller must already have Manage enums.
 * Side lists store the value on sideId. Plain lists store no side.
 * `attrs` carries extra list attributes such as `allowedRoleIds`, `latitude`, `longitude`.
 * Returns `{ id, label, sideId, ... }`.
 */
export async function createEnumChoice(listKey, label, sideId, attrs = {}) {
  const trimmed = String(label ?? '').trim()
  if (!trimmed) throw new Error('Enter a name.')
  const body = { label: trimmed, active: true, ...attrs }
  if (enumUsesSide(listKey)) {
    const storedSide = Number(sideId)
    if (!storedSide) throw new Error('Choose a side.')
    body.sideId = storedSide
  }
  const saved = await post(`/enums/${listKey}`, body)
  return mapChoice({
    ...body,
    ...(saved || {}),
    label: saved?.label || trimmed,
    sideId: saved?.sideId ?? body.sideId ?? null,
  })
}
