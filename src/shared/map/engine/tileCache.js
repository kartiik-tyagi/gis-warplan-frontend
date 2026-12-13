/** Shared decoded tiles for every map and every paint job. Keyed by the full request URL. */

const MAX = 512
const cache = new Map()

export function tileFromCache(url) {
  const hit = cache.get(url)
  if (!hit) return null
  cache.delete(url)
  cache.set(url, hit)
  return hit
}

export function putTile(url, image) {
  if (!url || !image) return
  if (cache.has(url)) cache.delete(url)
  cache.set(url, image)
  while (cache.size > MAX) {
    const oldest = cache.keys().next().value
    cache.delete(oldest)
  }
}

export function cacheSize() {
  return cache.size
}
