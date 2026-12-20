import { create } from 'zustand'

export const useLandDeployStore = create((set) => ({
  deployments: [],
  add(deployment) {
    set((state) => ({ deployments: [deployment, ...state.deployments] }))
  },
  updateGeometry(id, geometry) {
    set((state) => ({
      deployments: state.deployments.map((row) => (row.id === id ? { ...row, geometry } : row)),
    }))
  },
  remove(id) {
    set((state) => ({ deployments: state.deployments.filter((row) => row.id !== id) }))
  },
  clear() {
    set({ deployments: [] })
  },
}))
