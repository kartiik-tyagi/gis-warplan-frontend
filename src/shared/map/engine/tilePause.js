/** Pause tile fetches during pan/zoom so the UI thread stays free; flush on moveend. */

let paused = false
const waiting = []
const MAX_WAIT = 48

export function setTilesPaused(next) {
  paused = Boolean(next)
  if (paused || !waiting.length) return
  const jobs = waiting.splice(0)
  jobs.forEach((run) => run())
}

export function tilesPaused() {
  return paused
}

export function whenTilesAllowed(run) {
  if (!paused) {
    run()
    return
  }
  if (waiting.length >= MAX_WAIT) waiting.shift()
  waiting.push(run)
}
