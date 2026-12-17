import { get, put } from '../../shared/api/http'
import { listEnumChoices } from '../../shared/api/enumChoices'
import { arsenalFromMetadata, forceServiceIdForBook } from '../arsenal/arsenalModel'
import {
  emptyLandBook,
  landFromMetadata,
  metadataWithLand,
  validateLandBook,
} from './landModel'

export async function loadStandardOrbat(sideId) {
  try {
    return await get(`/sides/${sideId}/standard-orbat`)
  } catch (error) {
    if (error?.status === 404 || error?.code === 'NOT_FOUND') return null
    throw error
  }
}

export async function loadLandBook(sideId) {
  const orbat = await loadStandardOrbat(sideId)
  if (!orbat) return { orbat: null, land: emptyLandBook() }
  return { orbat, land: landFromMetadata(orbat.metadata) }
}

export async function saveLandBook(sideId, land, orbat) {
  if (!orbat) throw new Error('Create the standard ORBAT for this side first.')
  const arsenal = arsenalFromMetadata(orbat.metadata)
  const services = await listEnumChoices('force-service').catch(() => [])
  const next = validateLandBook(land, arsenal, forceServiceIdForBook(services, 'LAND'))
  const metadata = metadataWithLand(orbat.metadata || {}, next)
  const saved = await put(`/sides/${sideId}/standard-orbat`, {
    metadata,
    version: orbat.version,
  })
  return { orbat: saved, land: landFromMetadata(saved.metadata) }
}
