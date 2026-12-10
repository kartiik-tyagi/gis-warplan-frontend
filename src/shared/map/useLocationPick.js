import { create } from 'zustand'

/** At most four decimal places. */
export function roundCoordinate(value) {
  if (value === '' || value == null) return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round(number * 1e4) / 1e4
}

/** Keep a typed coordinate from growing past four decimal places. */
export function clampCoordinateText(raw) {
  const text = String(raw ?? '')
  if (text === '' || text === '-' || text === '.' || text === '-.') return text
  const negative = text.startsWith('-')
  const body = negative ? text.slice(1) : text
  const dot = body.indexOf('.')
  if (dot < 0) return `${negative ? '-' : ''}${body.replace(/[^\d]/g, '')}`
  const whole = body.slice(0, dot).replace(/[^\d]/g, '')
  const frac = body.slice(dot + 1).replace(/[^\d]/g, '').slice(0, 4)
  return `${negative ? '-' : ''}${whole}.${frac}`
}

let pickedAt = 0

/** True for a moment after a map click filled a form, so other map clicks do not also place a node. */
export function locationPickedJustNow() {
  return typeof performance !== 'undefined' && performance.now() - pickedAt < 400
}

/**
 * One form at a time can ask the map for a coordinate. Arm it, then the next map click
 * fills that form and disarms.
 */
export const useLocationPick = create((set, get) => ({
  armed: false,
  owner: null,
  token: 0,
  point: null,
  arm: (owner) => set({ armed: true, owner, point: null }),
  disarm: () => set({ armed: false }),
  offer: (latitude, longitude) => {
    if (!get().armed) return false
    pickedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    set((state) => ({
      armed: false,
      point: {
        owner: state.owner,
        latitude: roundCoordinate(latitude),
        longitude: roundCoordinate(longitude),
      },
      token: state.token + 1,
    }))
    return true
  },
}))
