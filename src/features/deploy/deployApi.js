import { get, post } from '../../shared/api/http'

export function loadDeployCatalogues(sideId) {
  return get('/deploy/catalogues', { sideId })
}

export function previewDeployCoverage(body) {
  return post('/deploy/coverage', body)
}

export function loadDemLayers() {
  return get('/map/dem-layers')
}

export function verifyDemLayer(layerId) {
  return post(`/map/layers/${layerId}/verify-dem`)
}

export function loadViewDefaults() {
  return get('/map/view-defaults')
}
