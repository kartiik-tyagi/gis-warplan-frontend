let playingOrbatId = ''
let playingReload = null
let standardSideId = ''
let standardReload = null

export function setOpenPlayingOrbat(id, reload) {
  playingOrbatId = id ? String(id) : ''
  playingReload = typeof reload === 'function' ? reload : null
}

export function setOpenStandardOrbat(sideId, reload) {
  standardSideId = sideId ? String(sideId) : ''
  standardReload = typeof reload === 'function' ? reload : null
}

export function openPlayingOrbatId() {
  return playingOrbatId
}

export function reloadOpenPlayingOrbat() {
  return playingReload ? playingReload() : Promise.resolve()
}

export function openStandardSideId() {
  return standardSideId
}

export function reloadOpenStandardOrbat() {
  return standardReload ? standardReload() : Promise.resolve()
}
