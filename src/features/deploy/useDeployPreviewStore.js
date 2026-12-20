import { create } from 'zustand'

export const useDeployPreviewStore = create((set) => ({
  sites: [],
  add(site) {
    set((state) => ({ sites: [site, ...state.sites] }))
  },
  remove(id) {
    set((state) => ({ sites: state.sites.filter((row) => row.id !== id) }))
  },
  clear() {
    set({ sites: [] })
  },
}))
