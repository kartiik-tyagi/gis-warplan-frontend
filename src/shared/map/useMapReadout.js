import { create } from 'zustand'

/** Pointer/zoom readout lives outside Frame so pan does not re-render the map tree. */
export const useMapReadout = create((set) => ({
  readout: null,
  setReadout: (readout) => set({ readout }),
}))
