import { create } from 'zustand'

/** Drag payload for a catalogue type dropped onto the map. */
export const ORBAT_TYPE_DRAG = 'application/x-orbat-type'

/** The ORBAT draft the map draws. The panel publishes it and clears it on close. */
export const useOrbatPicture = create((set) => ({
  active: false,
  editable: false,
  editingId: null,
  nodes: [],
  colour: '#2f6fed',
  iconTheme: null,
  placeTypeId: null,
  placeToken: 0,
  place: null,
  moveToken: 0,
  move: null,
  selectToken: 0,
  selectedId: null,
  parentId: null,
  show: (nodes, colour, editable, iconTheme, editingId = null) => set({
    active: true,
    nodes,
    colour: colour || '#2f6fed',
    editable: Boolean(editable),
    iconTheme: iconTheme || null,
    editingId,
  }),
  hide: () => set({
    active: false,
    editable: false,
    editingId: null,
    nodes: [],
    iconTheme: null,
    placeTypeId: null,
    placeToken: 0,
    place: null,
    moveToken: 0,
    move: null,
    hover: null,
    menu: null,
  }),
  setPlaceType: (placeTypeId) => set({ placeTypeId }),
  requestPlace: (longitude, latitude) => set((state) => ({
    place: { longitude, latitude, nodeTypeId: state.placeTypeId, parentId: state.parentId },
    placeToken: state.placeToken + 1,
    placeTypeId: null,
  })),
  requestDrop: (nodeTypeId, longitude, latitude) => set((state) => ({
    place: { longitude, latitude, nodeTypeId, chooseParent: true },
    placeToken: state.placeToken + 1,
  })),
  requestMove: (id, longitude, latitude) => set((state) => ({
    move: { id, longitude, latitude },
    moveToken: state.moveToken + 1,
  })),
  requestSelect: (id) => set((state) => ({ selectedId: id, selectToken: state.selectToken + 1 })),
  hover: null,
  menu: null,
  showHover: (hover) => set({ hover }),
  clearHover: () => set({ hover: null }),
  openMenu: (menu) => set({ menu, hover: null }),
  closeMenu: () => set({ menu: null }),
}))
