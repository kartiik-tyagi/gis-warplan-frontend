import TileState from 'ol/TileState'
import { putTile, tileFromCache } from './tileCache'
import { whenTilesAllowed } from './tilePause'

let worker = null
let nextId = 1
const pending = new Map()

function sameOrigin(url) {
  try {
    return new URL(url, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

function decoder() {
  if (worker) return worker
  try {
    worker = new Worker(new URL('./tileDecode.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => {
      const { id, bitmap, error } = event.data || {}
      const job = pending.get(id)
      if (!job) return
      pending.delete(id)
      if (error || !bitmap) job.reject(new Error('tile'))
      else job.resolve(bitmap)
    }
    worker.onerror = () => {
      pending.forEach((job) => job.reject(new Error('worker')))
      pending.clear()
      worker = null
    }
  } catch {
    worker = null
  }
  return worker
}

function fetchBitmap(url) {
  const host = decoder()
  if (!host) {
    return fetch(url, { credentials: 'omit' })
      .then((response) => {
        if (!response.ok) throw new Error('tile')
        return response.blob()
      })
      .then((blob) => createImageBitmap(blob))
  }
  return new Promise((resolve, reject) => {
    const id = nextId
    nextId += 1
    pending.set(id, { resolve, reject })
    host.postMessage({ id, url })
  })
}

function applyImage(tile, src, image) {
  if (typeof tile.setImage === 'function') {
    tile.setImage(image)
    return
  }
  const element = tile.getImage?.()
  if (element && 'src' in element && element !== image) element.src = src
}

/** GeoServer often has no CORS. fetch() then fails; an <img> still paints. */
function loadWithImg(tile, src) {
  const image = tile.getImage?.()
  if (!image || !('src' in image)) {
    tile.setState(TileState.ERROR)
    return
  }
  const finish = () => {
    putTile(src, image)
    applyImage(tile, src, image)
  }
  const fail = () => tile.setState(TileState.ERROR)
  if (typeof image.decode === 'function') {
    image.src = src
    image.decode().then(finish).catch(fail)
    return
  }
  image.addEventListener('load', finish, { once: true })
  image.addEventListener('error', fail, { once: true })
  image.src = src
}

/**
 * Same-origin tiles decode in a worker. Cross-origin WMS/WMTS uses an image
 * element so GeoServer without Access-Control-Allow-Origin still draws.
 */
export function sharedTileLoadFunction(tile, src) {
  const cached = tileFromCache(src)
  if (cached) {
    applyImage(tile, src, cached)
    return
  }
  whenTilesAllowed(() => {
    if (!sameOrigin(src)) {
      loadWithImg(tile, src)
      return
    }
    fetchBitmap(src)
      .then((image) => {
        putTile(src, image)
        applyImage(tile, src, image)
      })
      .catch(() => loadWithImg(tile, src))
  })
}
