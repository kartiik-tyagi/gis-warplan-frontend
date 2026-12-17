import { get, put } from '../../shared/api/http'
import { listEnumChoices } from '../../shared/api/enumChoices'
import {
  arsenalFromMetadata,
  emptyArsenal,
  forceServiceIdForBook,
  metadataWithArsenal,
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
 * Loads the arsenal (weapons only). Categories are enum rows and are not part of the metadata.
 */
export async function loadArsenalBook(sideId) {
  const orbat = await loadStandardOrbat(sideId)
  if (!orbat) return { orbat: null, arsenal: emptyArsenal() }
  return { orbat, arsenal: arsenalFromMetadata(orbat.metadata) }
}

export async function saveArsenalBook(sideId, arsenal, orbat) {
  if (!orbat) throw new Error('Create the standard ORBAT for this side first.')
  const services = await listEnumChoices('force-service').catch(() => [])
  const next = validateArsenal(arsenal, services.map((row) => row.id), forceServiceIdForBook(services, 'LAND'))
  const metadata = metadataWithArsenal(orbat.metadata || {}, next)
  const saved = await put(`/sides/${sideId}/standard-orbat`, {
    metadata,
    version: orbat.version,
  })
  return { orbat: saved, arsenal: arsenalFromMetadata(saved.metadata) }
}
