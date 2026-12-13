import { API_BASE } from '../api/http'

function configured() {
  const value = window.warplan && window.warplan.wsUrl
  if (typeof value === 'string' && value.trim()) {
    return value.trim().replace(/\/+$/, '')
  }
  return ''
}

/** SockJS endpoint. Production WAR is typically {context}/ws when the API is {context}/api/v1. */
export function sockJsUrl() {
  const explicit = configured()
  if (explicit) return explicit
  const base = API_BASE || '/api/v1'
  if (/^https?:\/\//i.test(base)) {
    return base.replace(/\/api\/v1\/?$/i, '/ws')
  }
  if (base.endsWith('/api/v1')) {
    const prefix = base.slice(0, -'/api/v1'.length)
    return `${prefix || ''}/ws` || '/ws'
  }
  return '/ws'
}
