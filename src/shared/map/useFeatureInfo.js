import { useEffect, useRef, useState } from 'react'
import { get } from '../api/http'

function queryableIds(filters) {
  const ids = []
  for (const filter of filters || []) {
    const rows = filter?.members?.length ? filter.members : [filter]
    for (const row of rows) {
      const on = filter?.members?.length
        ? (filter.renderMode === 'members' ? row.visible : filter.visible)
        : filter.visible
      if (!on || row.queryable === false || row.layerId == null) continue
      ids.push(row.layerId)
    }
  }
  return ids.slice(0, 12)
}

/** Attributes under the pointer. Older responses are discarded when the pointer moves. */
export function useFeatureInfo(latitude, longitude, filters, { enabled = true } = {}) {
  const [hits, setHits] = useState([])
  const requestId = useRef(0)
  const abortRef = useRef(null)

  useEffect(() => {
    const ids = queryableIds(filters)
    if (!enabled || latitude == null || longitude == null || !ids.length) {
      setHits([])
      return undefined
    }
    const id = ++requestId.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const timer = window.setTimeout(async () => {
      try {
        const body = await get('/map/feature-info', {
          latitude,
          longitude,
          layerIds: ids.join(','),
        }, { signal: controller.signal })
        if (id !== requestId.current) return
        setHits(Array.isArray(body) ? body : [])
      } catch (error) {
        if (error?.name === 'AbortError' || id !== requestId.current) return
        setHits([])
      }
    }, 120)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [latitude, longitude, filters, enabled])

  return hits
}
