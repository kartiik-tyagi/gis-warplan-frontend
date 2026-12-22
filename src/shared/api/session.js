import { ALL_FUNCTIONALITY_CODES, FunctionalityCodes, hasFunctionality } from '../auth/functionalityCodes'
import { navigationForFunctionalities, sectionsForFunctionalities } from '../auth/access'
import { logger } from '../lib/logger'
import { clockStart, plannedCenters, mapView as fallbackMapView } from './fixtures'
import { ApiError } from './errors'
import { get } from './http'
import { paletteFallback, roleLabel, themeFromEntity } from './mappers'
import { byDrawOrder } from '../map/drawOrder'
import { applyFilterVisibility, loadFilterVisibility } from '../map/filterVisibility'

function finiteOrNull(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function footprintPoint(row) {
  if (!row || typeof row !== 'object') return null
  const lon = finiteOrNull(row.lon)
  const lat = finiteOrNull(row.lat)
  if (lon == null || lat == null) return null
  const west = finiteOrNull(row.west) ?? lon
  const south = finiteOrNull(row.south) ?? lat
  const east = finiteOrNull(row.east) ?? lon
  const north = finiteOrNull(row.north) ?? lat
  return { lon, lat, west, south, east, north }
}

function footprintFields(source) {
  const points = Array.isArray(source?.footprintPoints)
    ? source.footprintPoints.map(footprintPoint).filter(Boolean)
    : []
  return {
    footprintEnabled: Boolean(source?.footprintEnabled),
    footprintMinZoom: finiteOrNull(source?.footprintMinZoom),
    footprintMaxZoom: finiteOrNull(source?.footprintMaxZoom),
    footprintIcon: source?.footprintIcon || '',
    footprintPoints: points,
  }
}

function queryFields(source) {
  return {
    cqlFilter: source?.cqlFilter || source?.cqlTemplate || '',
    cqlTemplate: source?.cqlTemplate || source?.cqlFilter || '',
    viewParams: source?.viewParams || '',
    sideIds: source?.sideIds || '',
  }
}

function paintFields(source) {
  return {
    layerId: source?.id ?? source?.layerId ?? null,
    wmsUrl: source?.wmsUrl || '',
    wmtsUrl: source?.wmtsUrl || '',
    styleName: source?.styleName || '',
    defaultStyle: source?.defaultStyle || '',
    format: source?.format || 'image/png',
    wmtsAvailable: source?.wmtsAvailable,
    queryable: source?.queryable !== false,
    west: finiteOrNull(source?.west),
    south: finiteOrNull(source?.south),
    east: finiteOrNull(source?.east),
    north: finiteOrNull(source?.north),
  }
}

function memberFromConfig(member, layer) {
  const source = { ...layer, ...member, id: layer?.id ?? member?.id }
  return {
    id: member.code,
    label: member.label || layer?.label,
    layers: member.wmsLayers || layer?.wmsLayers || '',
    base: Boolean(member.baseLayer ?? layer?.baseLayer),
    transparent: member.transparent !== false,
    visible: member.defaultVisible !== false,
    opacity: Number(member.defaultOpacity ?? layer?.defaultOpacity ?? 1),
    minZoom: member.minZoom ?? layer?.minZoom ?? null,
    maxZoom: member.maxZoom ?? layer?.maxZoom ?? null,
    sortOrder: Number.isFinite(Number(member.sortOrder)) ? Number(member.sortOrder) : 100,
    ...queryFields({ ...layer, ...member }),
    ...footprintFields({ ...layer, ...member }),
    ...paintFields(source),
  }
}

/**
 * Map Filters = catalog groups (with members), then active layers that are not in a group.
 * Same top-first order as Map Layers; the first row draws on top.
 * Free-text layer.groupName is ignored for grouping.
 */
function filtersFromMapConfig(mapConfig) {
  const groups = Array.isArray(mapConfig?.groups) ? mapConfig.groups : []
  const layers = Array.isArray(mapConfig?.layers) ? mapConfig.layers : []
  const layerByCode = new Map(layers.filter((layer) => layer?.code).map((layer) => [layer.code, layer]))
  const groupedCodes = new Set()

  const groupFilters = groups.map((group) => {
    const groupVisible = Boolean(group.defaultVisible)
    const members = (group.members || []).map((member) => {
      if (member?.code) groupedCodes.add(member.code)
      return memberFromConfig(member, layerByCode.get(member.code))
    }).sort(byDrawOrder)
    const joined = members.map((member) => member.layers).filter(Boolean).join(',')
    return {
      id: `group:${group.code}`,
      kind: 'group',
      groupCode: group.code,
      label: group.label || group.code,
      group: group.label || group.code,
      layers: joined,
      geoGroup: false,
      base: Boolean(group.baseLayer),
      transparent: group.transparent !== false,
      visible: groupVisible,
      opacity: 1,
      sortOrder: Number.isFinite(Number(group.sortOrder)) ? Number(group.sortOrder) : 100,
      renderMode: 'group',
      ...queryFields(group),
      members,
    }
  })

  const soloFilters = layers
    .filter((layer) => layer && layer.code && !groupedCodes.has(layer.code))
    .map((layer) => ({
      id: layer.code,
      kind: 'layer',
      label: layer.label || layer.code,
      group: layer.label || layer.code,
      layers: layer.wmsLayers || '',
      base: Boolean(layer.baseLayer),
      transparent: layer.transparent !== false,
      visible: Boolean(layer.defaultVisible),
      opacity: Number(layer.defaultOpacity ?? 1),
      minZoom: layer.minZoom ?? null,
      maxZoom: layer.maxZoom ?? null,
      sortOrder: Number.isFinite(Number(layer.sortOrder)) ? Number(layer.sortOrder) : 100,
      ...queryFields(layer),
      ...footprintFields(layer),
      ...paintFields(layer),
    }))

  return [...groupFilters.sort(byDrawOrder), ...soloFilters.sort(byDrawOrder)]
}

function mapViewFromConfig(mapConfig) {
  const view = mapConfig?.view
  if (!view) return { ...fallbackMapView }
  return {
    latitude: Number.isFinite(view.centerLat) ? view.centerLat : fallbackMapView.latitude,
    longitude: Number.isFinite(view.centerLon) ? view.centerLon : fallbackMapView.longitude,
    zoom: Number.isFinite(view.zoom) ? view.zoom : fallbackMapView.zoom,
    minZoom: Number.isFinite(view.minZoom) ? view.minZoom : fallbackMapView.minZoom,
    maxZoom: Number.isFinite(view.maxZoom) ? view.maxZoom : fallbackMapView.maxZoom,
    dataCrs: view.dataCrs || 'EPSG:4326',
    viewCrs: view.viewCrs || 'EPSG:3857',
  }
}

/** A call the signed-in user may not be allowed to make; the session still has to build. */
async function soft(promise, fallback) {
  try {
    const value = await promise
    return value ?? fallback
  } catch (error) {
    if (error?.code === 'UNAUTHORIZED') throw error
    logger.info('session.optional_unavailable', { code: error?.code || 'UNKNOWN', message: error?.message })
    return fallback
  }
}

export function profileFromMe(me, sides) {
  const side = sides.find((item) => item.id === me.administeredSideId)
  const admin = (me.roleCodes || []).includes('ADMINISTRATOR')
  const roles = (me.roleCodes || []).map(roleLabel)
  return {
    id: String(me.userId),
    title: me.name,
    role: roles.join(', ') || 'User',
    service: side?.name || (admin ? 'Exercise Controller' : ''),
    avatarUrl: '',
    iconPath: me.iconPath || '',
  }
}

/** Fetches everything the shell needs besides `me` and shapes it like the session schema. */
export async function buildSession(me) {
  const applicationName = String(me.applicationName || '').trim()
  if (!applicationName) {
    throw new ApiError('The application title was not provided.', 'BAD_RESPONSE')
  }
  const isAdministrator = (me.roleCodes || []).includes('ADMINISTRATOR')
  const functionalities = isAdministrator
    ? [...ALL_FUNCTIONALITY_CODES]
    : (me.functionalityCodes || [])
  const canScenario = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_SCENARIO)
  const canViewScenario = hasFunctionality(functionalities, FunctionalityCodes.VIEW_SCENARIO)
  const canGame = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_GAME)
  const canDirectives = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_RM_DIRECTIVES)
  const canViewDirectives = hasFunctionality(functionalities, FunctionalityCodes.VIEW_RM_DIRECTIVES)
  const canNationalAim = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_NATIONAL_AIM)
  const canViewNationalAim = hasFunctionality(functionalities, FunctionalityCodes.VIEW_NATIONAL_AIM)
  const canCosc = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_COSC_INSTRUCTIONS)
  const canViewCosc = hasFunctionality(functionalities, FunctionalityCodes.VIEW_COSC_INSTRUCTIONS)
  const canTheatreInstructions = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_THEATRE_INSTRUCTIONS)

  const needScenarios =
    canScenario ||
    canViewScenario ||
    canGame ||
    canDirectives ||
    canViewDirectives ||
    canNationalAim ||
    canViewNationalAim ||
    canCosc ||
    canViewCosc ||
    canTheatreInstructions

  const [themeRows, sides, scenarioRows, mapConfig] = await Promise.all([
    soft(get('/themes'), []),
    soft(get('/sides'), []),
    needScenarios ? soft(get('/scenarios'), []) : Promise.resolve([]),
    soft(get('/map/config'), null),
  ])

  if (!mapConfig || (!mapConfig.layers?.length && !mapConfig.groups?.length)) {
    logger.info('session.map_catalog_empty', {
      hasConfig: Boolean(mapConfig),
      layers: mapConfig?.layers?.length || 0,
      groups: mapConfig?.groups?.length || 0,
    })
  }

  const needGames = canGame || canNationalAim || canCosc || canViewCosc || canTheatreInstructions
  const gameLists = needGames
    ? await Promise.all(scenarioRows.map((row) => soft(get(`/scenarios/${row.id}/games`), [])))
    : []
  const gameRows = gameLists.flat()

  const themes = themeRows.map(themeFromEntity)
  const isApex = me.name === 'APEX'
  const chosen = themes.find((item) => item.id === String(me.themeId)) || paletteFallback()
  const selectable = themes.filter((item) => item.holderKind === 'FREE' || item.loginTheme || item.id === String(me.themeId))
  const canSelectTheme = isApex && hasFunctionality(functionalities, FunctionalityCodes.CHOOSE_THEME)

  const scenarios = scenarioRows.map((row) => ({ id: String(row.id), name: row.name, active: Boolean(row.active) }))
  const activeScenario =
    scenarios.find((item) => item.active) ||
    (me.activeScenarioId != null ? scenarios.find((item) => item.id === String(me.activeScenarioId)) : null) ||
    (me.activeScenarioId != null ? { id: String(me.activeScenarioId), name: '', active: true } : null)
  const games = gameRows.map((row) => ({
    id: String(row.id),
    name: row.name,
    open: true,
    scenarioId: String(row.scenarioId),
    active: Boolean(row.active),
    dateTime: row.dateTime || '',
    sunrise: row.sunrise || '',
    sunset: row.sunset || '',
    moonphases: row.moonphases || '',
    description: row.description || '',
  }))
  const activeGame =
    games.find((item) => item.active) ||
    (me.activeGameId != null
      ? games.find((item) => item.id === String(me.activeGameId)) || {
          id: String(me.activeGameId),
          name: me.activeGameName || '',
          open: true,
          scenarioId: activeScenario?.id || '',
          active: true,
          dateTime: '',
          sunrise: '',
          sunset: '',
          moonphases: '',
          description: '',
        }
      : null)
  const navigation = navigationForFunctionalities(functionalities)
  const sections = sectionsForFunctionalities(functionalities)
  if (!navigation.length && !sections.length) {
    throw new ApiError('This account has no map or administration access.', 'FORBIDDEN')
  }

  const catalogFilters = filtersFromMapConfig(mapConfig)
  const filters = applyFilterVisibility(catalogFilters, loadFilterVisibility(me.userId))

  return {
    profile: profileFromMe(me, sides),
    theme: chosen,
    themes: canSelectTheme && selectable.length ? selectable : [chosen],
    canSelectTheme,
    scenarios,
    selectedScenarioId: activeScenario?.id || (me.activeScenarioId != null ? String(me.activeScenarioId) : ''),
    activeScenarioId: activeScenario?.id || (me.activeScenarioId != null ? String(me.activeScenarioId) : ''),
    activeGame: {
      id: activeGame?.id || (me.activeGameId != null ? String(me.activeGameId) : ''),
      name: activeGame?.name || me.activeGameName || '',
    },
    games,
    navigation,
    sections,
    resources: [],
    plans: [],
    filters,
    phases: [],
    canSelectScenario: canScenario,
    canSelectGame: canGame,
    canControlGame: canGame,
    mapView: mapViewFromConfig(mapConfig),
    plannedCenters,
    mapService: mapConfig?.server?.wmsUrl || '',
    mapTileUrl: mapConfig?.server?.wmtsUrl || '',
    mapConfig: mapConfig || null,
    clockStart,
    applicationName,
    logoUrl: me.logoUrl || '',
    faviconUrl: me.faviconUrl || '',
    exerciseTitle: applicationName,
    classification: 'EXERCISE',
    demoMode: false,
    functionalities: [...functionalities],
    me: {
      userId: me.userId,
      name: me.name,
      roleCodes: me.roleCodes || [],
      administeredSideId: me.administeredSideId ?? null,
      homeSideId: me.homeSideId ?? null,
      standardOrbatId: me.standardOrbatId ?? null,
      standardNodeId: me.standardNodeId ?? null,
      playingOrbatId: me.playingOrbatId ?? null,
      playingNodeId: me.playingNodeId ?? null,
      canWork: me.canWork !== false,
      workBlockedReason: me.workBlockedReason || '',
    },
  }
}
