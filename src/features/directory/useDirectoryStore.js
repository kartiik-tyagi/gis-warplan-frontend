import { create } from 'zustand'
import * as api from '../../shared/api/client'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'

let subscription = null

function withoutOpacity(value) {
  if (!value || typeof value !== 'object') return value
  const { opacity, ...rest } = value
  return rest
}

function apply(set, get, data) {
  const previous = get().data
  const changed = JSON.stringify(previous) !== JSON.stringify(data)
  if (previous && !changed) return
  const opacityOnly = previous && JSON.stringify(withoutOpacity(previous)) === JSON.stringify(withoutOpacity(data))
  set({ data, ready: true, revision: opacityOnly ? get().revision : get().revision + 1 })
}

export const useDirectoryStore = create((set, get) => ({
  ready: false,
  data: null,
  revision: 0,
  surface: 'picture',
  tool: 'select',
  curved: false,
  stampId: 'objective',
  symbolId: 'friendly-infantry',
  pending: null,
  /** When 'air' or 'land', shape drawend fills the matching draft instead of the keep-graphic dialog. */
  drawingFor: null,
  airDraft: null,
  landDraft: null,
  measure: '',
  /** Finished measure geometry kept on the map for measureDurationSec (independent of Draw). */
  measureHold: null,
  measureDurationSec: 5,
  selectedId: null,
  entityOpen: false,
  graphicQuery: { layer: '', phase: '' },
  async load(userId) {
    const data = await api.loadWorkbench(userId)
    apply(set, get, data)
    if (subscription) subscription()
    subscription = api.subscribeWorkbench(userId, (next) => {
      if (next) apply(set, get, next)
    })
  },
  reset() {
    if (subscription) subscription()
    subscription = null
    set({
      ready: false,
      data: null,
      surface: 'picture',
      tool: 'select',
      pending: null,
      drawingFor: null,
      airDraft: null,
      landDraft: null,
      measure: '',
      measureHold: null,
      selectedId: null,
      entityOpen: false,
    })
  },
  async run(work) {
    try {
      const data = await work()
      apply(set, get, data)
      return data
    } catch (error) {
      useToastStore.getState().push(error?.message || 'The change could not be made.', 'error')
      throw error
    }
  },
  setSurface(surface) {
    set({ surface, tool: 'select', measure: '', measureHold: null, drawingFor: null, airDraft: null, landDraft: null })
  },
  setTool(tool) {
    set({ tool, drawingFor: null, airDraft: null, landDraft: null })
  },
  setAirTool(shape) {
    set({ tool: shape, drawingFor: 'air', airDraft: null, landDraft: null, pending: null })
  },
  setLandTool(shape) {
    set({ tool: shape, drawingFor: 'land', airDraft: null, landDraft: null, pending: null })
  },
  setLandDraft(landDraft) {
    set({ landDraft })
  },
  clearLandDraft() {
    set({ landDraft: null })
  },
  setAirDraft(airDraft) {
    set({ airDraft })
  },
  clearAirDraft() {
    set({ airDraft: null })
  },
  setCurved(curved) {
    set({ curved })
  },
  setStamp(stampId) {
    set({ stampId })
  },
  setSymbol(symbolId) {
    set({ symbolId })
  },
  setPending(pending) {
    set({ pending })
  },
  setMeasure(measure) {
    set({ measure })
  },
  setMeasureHold(hold) {
    set({
      measureHold: hold,
      measure: hold?.label || '',
    })
  },
  clearMeasureHold() {
    set({ measureHold: null, measure: '' })
  },
  setMeasureDurationSec(sec) {
    const parsed = Number(sec)
    set({ measureDurationSec: Number.isFinite(parsed) && parsed >= 0 ? parsed : 5 })
  },
  select(id, entityOpen = false) {
    set({ selectedId: id, entityOpen })
  },
  closeEntity() {
    set({ entityOpen: false })
  },
  setGraphicQuery(patch) {
    set({ graphicQuery: { ...get().graphicQuery, ...patch } })
  },
}))

export function useCommit() {
  const userId = useSessionStore((state) => state.session?.profile?.id)
  const run = useDirectoryStore((state) => state.run)
  return (work) => run(() => work(userId))
}
