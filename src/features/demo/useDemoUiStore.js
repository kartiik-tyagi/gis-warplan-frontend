import { create } from 'zustand'
import { DRY_RUN_SPEEDS, STEP_UNITS } from './mockApi'

const KEY = 'gis-warplan.demo-ui'

const DEFAULT_INTERVALS = Object.freeze({
  air: 'min',
  land: 'hour',
  water: 'hour',
})

function readEnabled() {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function stepMs(unitId) {
  return STEP_UNITS.find((unit) => unit.id === unitId)?.ms || 60_000
}

export const useDemoUiStore = create((set, get) => ({
  enabled: readEnabled(),
  messengerOpen: readEnabled(),
  messengerCollapsed: true,
  messengerChatId: null,
  seekbarCollapsed: false,

  /** time | event */
  mode: 'time',
  /** normal (1x) | dryrun (up to 60x) */
  runKind: 'normal',
  speed: 10,
  updateIntervals: { ...DEFAULT_INTERVALS },
  playing: false,
  positionMs: null,
  range: { startMs: null, endMs: null },
  autoPauseAt: '',
  timeline: null,
  domainTicks: { air: null, land: null, water: null },

  setEnabled: (enabled) => {
    try {
      sessionStorage.setItem(KEY, enabled ? '1' : '0')
    } catch {
      // ignore
    }
    set({
      enabled: Boolean(enabled),
      ...(enabled
        ? { messengerOpen: true, messengerCollapsed: true, messengerChatId: null }
        : { messengerOpen: false, messengerCollapsed: true, messengerChatId: null, playing: false }),
    })
  },

  openMessenger: () => set({
    messengerOpen: true,
    messengerCollapsed: false,
    messengerChatId: null,
    seekbarCollapsed: true,
  }),
  closeMessenger: () => set({ messengerOpen: false, messengerCollapsed: true, messengerChatId: null }),
  toggleMessenger: () => {
    const { messengerOpen } = get()
    if (messengerOpen) {
      set({ messengerOpen: false, messengerCollapsed: true, messengerChatId: null })
      return
    }
    set({ messengerOpen: true, messengerCollapsed: false, messengerChatId: null, seekbarCollapsed: true })
  },
  setMessengerCollapsed: (messengerCollapsed) => {
    const next = Boolean(messengerCollapsed)
    set({
      messengerCollapsed: next,
      ...(next ? { messengerChatId: null } : { seekbarCollapsed: true }),
    })
  },
  openMessengerChat: (messengerChatId) => set({
    messengerOpen: true,
    messengerCollapsed: false,
    messengerChatId: messengerChatId || null,
    seekbarCollapsed: true,
  }),
  closeMessengerChat: () => set({ messengerChatId: null }),
  setSeekbarCollapsed: (seekbarCollapsed) => set({ seekbarCollapsed: Boolean(seekbarCollapsed) }),

  setTimeline: (timeline) => {
    if (!timeline) {
      set({
        timeline: null,
        range: { startMs: null, endMs: null },
        positionMs: null,
        domainTicks: { air: null, land: null, water: null },
      })
      return
    }
    const start = timeline.startMs
    const hadTimeline = Boolean(get().timeline)
    set({
      timeline,
      range: { startMs: start, endMs: timeline.endMs },
      positionMs: get().positionMs ?? start,
      updateIntervals: hadTimeline
        ? get().updateIntervals
        : {
            air: timeline.domains?.air?.defaultStep || DEFAULT_INTERVALS.air,
            land: timeline.domains?.land?.defaultStep || DEFAULT_INTERVALS.land,
            water: timeline.domains?.water?.defaultStep || DEFAULT_INTERVALS.water,
          },
      domainTicks: { air: start, land: start, water: start },
    })
  },

  setMode: (mode) => set({ mode }),
  setRunKind: (runKind) => {
    if (runKind === 'normal') {
      set({ runKind: 'normal', speed: 1 })
      return
    }
    const current = get().speed
    set({
      runKind: 'dryrun',
      speed: DRY_RUN_SPEEDS.includes(current) ? current : 10,
    })
  },
  setUpdateInterval: (domain, unitId) => {
    if (!STEP_UNITS.some((unit) => unit.id === unitId)) return
    set({
      updateIntervals: {
        ...get().updateIntervals,
        [domain]: unitId,
      },
    })
  },
  setSpeed: (speed) => {
    if (!DRY_RUN_SPEEDS.includes(speed)) return
    set({ runKind: 'dryrun', speed })
  },
  setAutoPauseAt: (autoPauseAt) => set({ autoPauseAt: autoPauseAt || '' }),

  effectiveSpeed: () => {
    const { runKind, speed } = get()
    return runKind === 'normal' ? 1 : speed
  },

  setPositionMs: (positionMs) => {
    const { range, updateIntervals, domainTicks } = get()
    if (positionMs == null || range.startMs == null || range.endMs == null) {
      set({ positionMs })
      return
    }
    const clamped = Math.min(range.endMs, Math.max(range.startMs, positionMs))
    const nextTicks = { ...domainTicks }
    for (const domain of ['air', 'land', 'water']) {
      const interval = stepMs(updateIntervals[domain])
      const elapsed = clamped - range.startMs
      const tickIndex = Math.floor(elapsed / interval)
      nextTicks[domain] = range.startMs + tickIndex * interval
    }
    set({ positionMs: clamped, domainTicks: nextTicks })
  },

  play: () => {
    const { range, positionMs, runKind, speed } = get()
    if (runKind === 'dryrun' && speed <= 0) return
    if (range.endMs != null && positionMs != null && positionMs >= range.endMs) {
      get().setPositionMs(range.startMs)
    }
    set({ playing: true })
  },
  pause: () => set({ playing: false }),
  stop: () => {
    const start = get().range.startMs
    set({ playing: false })
    if (start != null) get().setPositionMs(start)
  },
  seekBy: (deltaMs) => {
    const { positionMs } = get()
    if (positionMs == null) return
    get().setPositionMs(positionMs + deltaMs)
  },
  seekToEvent: (direction) => {
    const { timeline, positionMs } = get()
    if (!timeline?.domains || positionMs == null) return
    const events = Object.entries(timeline.domains)
      .flatMap(([key, domain]) => (domain.events || []).map((event) => ({ ...event, domainKey: key, domainLabel: domain.label })))
      .sort((a, b) => a.at - b.at)
    if (!events.length) return
    if (direction < 0) {
      const prev = [...events].reverse().find((event) => event.at < positionMs - 1)
      if (prev) get().setPositionMs(prev.at)
      return
    }
    const next = events.find((event) => event.at > positionMs + 1)
    if (next) get().setPositionMs(next.at)
  },
}))

export const DEMO_SECTIONS = [
  { id: 'messenger', kicker: 'Demo', label: 'Internal Messenger', icon: 'messenger' },
]
