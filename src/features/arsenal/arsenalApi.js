import { get, put } from '../../shared/api/http'
import {
  arsenalFromMetadata,
  emptyArsenal,
  metadataWithArsenal,
  promoteAirWeaponsToArsenal,
  validateArsenal,
} from './arsenalModel'

export async function loadStandardOrbat(sideId) {
  try {
    return await get(`/sides/${sideId}/standard-orbat`)
  } catch (error) {
    if (error?.status === 404 || error?.code === 'NOT_FOUND') return null
    throw error
  }
}

/**
 * Loads arsenal; auto-promotes legacy air.weapons when arsenal is empty and persists once.
 */
export async function loadArsenalBook(sideId) {
  const orbat = await loadStandardOrbat(sideId)
  if (!orbat) return { orbat: null, arsenal: emptyArsenal() }
  const { arsenal, migrated } = promoteAirWeaponsToArsenal(orbat.metadata)
  if (migrated) {
    const metadata = metadataWithArsenal(orbat.metadata || {}, validateArsenal(arsenal))
    const saved = await put(`/sides/${sideId}/standard-orbat`, {
      metadata,
      version: orbat.version,
    })
    return { orbat: saved, arsenal: arsenalFromMetadata(saved.metadata) }
  }
  return { orbat, arsenal: arsenalFromMetadata(orbat.metadata) }
}

export async function saveArsenalBook(sideId, arsenal, orbat) {
  if (!orbat) throw new Error('Create the standard ORBAT for this side first.')
  const next = validateArsenal(arsenal)
  const metadata = metadataWithArsenal(orbat.metadata || {}, next)
  const saved = await put(`/sides/${sideId}/standard-orbat`, {
    metadata,
    version: orbat.version,
  })
  return { orbat: saved, arsenal: arsenalFromMetadata(saved.metadata) }
}

export async function listEnumChoices(listKey, fallback = []) {
  try {
    const rows = await get(`/enums/${listKey}/choices`)
    if (rows?.length) {
      return rows.map((row) => ({ code: row.code, label: row.label || row.code }))
    }
  } catch {
    /* use fallback */
  }
  return fallback
}
