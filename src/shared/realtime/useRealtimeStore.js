import { create } from 'zustand'

export const useRealtimeStore = create((set) => ({
  status: 'offline',
  lastEventAt: null,
  publishById: {},
  setStatus: (status) => set({ status }),
  applyPublish: (entity) => {
    const id = entity?.id
    if (id == null) return
    set((state) => ({
      lastEventAt: Date.now(),
      publishById: { ...state.publishById, [String(id)]: entity },
    }))
  },
  noteEvent: () => set({ lastEventAt: Date.now() }),
}))

export function isRealtimeConnected() {
  return useRealtimeStore.getState().status === 'connected'
}
