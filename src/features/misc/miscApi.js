import { get, put } from '../../shared/api/http'
import {
  emptyMiscBook,
  metadataWithMisc,
  miscFromMetadata,
  validateMiscBook,
} from './miscModel'

export async function loadStandardOrbat(sideId) {
  try {
    return await get(`/sides/${sideId}/standard-orbat`)
  } catch (error) {
    if (error?.status === 404 || error?.code === 'NOT_FOUND') return null
    throw error
  }
}

export async function loadMiscBook(sideId) {
  const orbat = await loadStandardOrbat(sideId)
  if (!orbat) return { orbat: null, misc: emptyMiscBook() }
  return { orbat, misc: miscFromMetadata(orbat.metadata) }
}

export async function saveMiscBook(sideId, misc, orbat) {
  if (!orbat) throw new Error('Create the standard ORBAT for this side first.')
  const next = validateMiscBook(misc)
  const metadata = metadataWithMisc(orbat.metadata || {}, next)
  const saved = await put(`/sides/${sideId}/standard-orbat`, {
    metadata,
    version: orbat.version,
  })
  return { orbat: saved, misc: miscFromMetadata(saved.metadata) }
}
