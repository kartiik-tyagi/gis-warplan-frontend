import { create } from 'zustand'

/**
 * Form-owned polygon draw. Arm with an owner id; MapStage attaches an OL Draw while armed.
 * On finish, {@code ring} is [{lon,lat},…] in WGS84.
 */
export const usePolygonDraw = create((set) => ({
  armed: false,
  owner: null,
  token: 0,
  ring: null,
  arm: (owner) => set({ armed: true, owner, ring: null }),
  disarm: () => set({ armed: false, owner: null }),
  finish: (ring) => set((state) => ({
    armed: false,
    owner: state.owner,
    ring,
    token: state.token + 1,
  })),
}))
