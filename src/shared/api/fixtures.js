/** Residual defaults used only when the remote map catalog is empty or unavailable. */
export const phases = []

/** Neutral world home view — not a pre-seeded regional catalog. */
export const mapView = {
  latitude: 0,
  longitude: 0,
  zoom: 2,
  minZoom: 0,
  maxZoom: 19,
  dataCrs: 'EPSG:4326',
  viewCrs: 'EPSG:3857',
}

export const plannedCenters = []

/** Empty until an administrator configures a GIS server. */
export const mapService = ''

export const clockStart = '2026-10-28T06:00:00'
