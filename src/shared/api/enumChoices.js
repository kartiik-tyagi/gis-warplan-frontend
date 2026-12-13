import { get, post } from './http'

/**
 * Lists whose rows belong to a side. Fallback when list meta is not loaded yet.
 * Prefer {@link getEnumListMeta}.sideSpecific from GET /enums.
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

let listsCache = null
let listsPending = null

/** Clears cached GET /enums (after create/update so attribute schema stays fresh). */
export function clearEnumListMetaCache() {
  listsCache = null
  listsPending = null
}

/** Known lists that service managers may edit without Manage enums. */
const WEAPON_CATEGORY_META = Object.freeze({
  'air-weapon-category': { key: 'air-weapon-category', label: 'Air weapon category', sideSpecific: true, attributes: [] },
  'land-weapon-category': { key: 'land-weapon-category', label: 'Land weapon category', sideSpecific: true, attributes: [] },
  'naval-weapon-category': { key: 'naval-weapon-category', label: 'Naval weapon category', sideSpecific: true, attributes: [] },
})

/** All enum list definitions: `{ key, label, sideSpecific, attributes }`. Needs Manage enums. */
export async function listEnumDefs() {
  if (listsCache) return listsCache
  if (!listsPending) {
    listsPending = get('/enums')
      .then((rows) => {
        listsCache = Array.isArray(rows) ? rows : []
        return listsCache
      })
      .finally(() => {
        listsPending = null
      })
  }
  return listsPending
}

export async function getEnumListMeta(listKey) {
  try {
    const lists = await listEnumDefs()
    const found = lists.find((item) => item.key === listKey)
    if (found) return found
  } catch {
    // Fall through to the local weapon-category definitions.
  }
  const fallback = WEAPON_CATEGORY_META[listKey]
  if (fallback) return fallback
  if (SIDE_ENUMS.has(listKey)) {
    return { key: listKey, label: listKey, sideSpecific: true, attributes: [] }
  }
  throw new Error('The list was not found.')
}

export function enumUsesSide(listKey) {
  if (listsCache) {
    const found = listsCache.find((item) => item.key === listKey)
    if (found) return Boolean(found.sideSpecific)
  }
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
 * Pass either legacy `(listKey, label, sideId, attrs)` or `(listKey, draftBody)` where
 * draftBody is `{ label, active?, sideId?, allowedRoleIds?, latitude?, longitude?, ... }`.
 */
export async function createEnumChoice(listKey, labelOrDraft, sideId, attrs = {}) {
  let body
  if (labelOrDraft && typeof labelOrDraft === 'object' && !Array.isArray(labelOrDraft)) {
    body = { active: true, ...labelOrDraft }
  } else {
    const trimmed = String(labelOrDraft ?? '').trim()
    if (!trimmed) throw new Error('Enter a label.')
    body = { label: trimmed, active: true, ...attrs }
    if (sideId != null && sideId !== '') body.sideId = Number(sideId)
  }
  const trimmed = String(body.label ?? '').trim()
  if (!trimmed) throw new Error('Enter a label.')
  body.label = trimmed

  let sideSpecific = enumUsesSide(listKey)
  try {
    const meta = await getEnumListMeta(listKey)
    sideSpecific = Boolean(meta.sideSpecific)
  } catch {
    // Fall back to the local side set when meta cannot be loaded.
  }
  if (sideSpecific) {
    const storedSide = Number(body.sideId)
    if (!storedSide) throw new Error('Choose a side.')
    body.sideId = storedSide
  } else {
    delete body.sideId
  }

  const saved = await post(`/enums/${listKey}`, body)
  clearEnumListMetaCache()
  return mapChoice({
    ...body,
    ...(saved || {}),
    label: saved?.label || trimmed,
    sideId: saved?.sideId ?? body.sideId ?? null,
  })
}
