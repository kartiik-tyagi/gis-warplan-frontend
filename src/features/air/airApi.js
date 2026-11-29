import { get, put } from '../../shared/api/http'
import {
  airFromMetadata,
  emptyAirBook,
  metadataWithAir,
  validateAirBook,
} from './airModel'

export async function loadStandardOrbat(sideId) {
  try {
    return await get(`/sides/${sideId}/standard-orbat`)
  } catch (error) {
    if (error?.status === 404 || error?.code === 'NOT_FOUND') return null
    throw error
  }
}

export async function loadAirBook(sideId) {
  const orbat = await loadStandardOrbat(sideId)
  if (!orbat) return { orbat: null, air: emptyAirBook() }
  return { orbat, air: airFromMetadata(orbat.metadata) }
}

/**
 * Saves only metadata.std.air. Does not re-send orbatJson, so incomplete AIRBASE fields
 * (e.g. missing capacity) cannot block creating aircraft or holdings.
 */
export async function saveAirBook(sideId, air, orbat) {
  if (!orbat) throw new Error('Create the standard ORBAT for this side first.')
  const nextAir = validateAirBook(air)
  const metadata = metadataWithAir(orbat.metadata || {}, nextAir)
  const saved = await put(`/sides/${sideId}/standard-orbat`, {
    metadata,
    version: orbat.version,
  })
  return { orbat: saved, air: airFromMetadata(saved.metadata) }
}

export async function listAirWeaponTypes() {
  try {
    return (await get('/enums/air-weapon-type/choices')) || []
  } catch {
    return []
  }
}

export async function listEnumChoices(listKey, fallback) {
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
