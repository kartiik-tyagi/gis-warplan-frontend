import { FunctionalityCodes, hasFunctionality, MISC_FUNCTIONALITY_CODES } from './functionalityCodes'

export function hasAny(functionalities, ...codes) {
  return codes.some((code) => hasFunctionality(functionalities, code))
}

/** Any of the separate administration screens. */
export function canOpenDirectory(functionalities) {
  return hasAny(
    functionalities,
    FunctionalityCodes.MANAGE_USERS,
    FunctionalityCodes.MANAGE_SIDES,
    FunctionalityCodes.MANAGE_ROLES,
    FunctionalityCodes.MANAGE_THEMES,
    FunctionalityCodes.MANAGE_NODE_TYPES,
    FunctionalityCodes.MANAGE_ENUMS,
    FunctionalityCodes.MANAGE_AIR,
    FunctionalityCodes.MANAGE_LAND,
    FunctionalityCodes.MANAGE_NAVAL,
    ...MISC_FUNCTIONALITY_CODES,
  )
}

/** Any ORBAT capability opens the ORBAT panel (view or manage). */
export function canOpenOrbat(functionalities) {
  return hasAny(
    functionalities,
    FunctionalityCodes.VIEW_ORBAT,
    FunctionalityCodes.MANAGE_STANDARD_ORBAT,
    FunctionalityCodes.MANAGE_PLAYING_ORBAT,
    FunctionalityCodes.MANAGE_ALLIANCE,
    FunctionalityCodes.MARK_AS_USER,
  )
}

export function isAdminLike(functionalities) {
  return canOpenDirectory(functionalities) || canOpenOrbat(functionalities)
}

function item(id, label, icon) {
  return { id, label, icon }
}

/** True when the role can open the section to read it, but not manage/edit it. */
function viewOnlySection(functionalities, manageCode, viewCode) {
  return hasFunctionality(functionalities, viewCode) && !hasFunctionality(functionalities, manageCode)
}

/** Application-menu sections, gated by functionality. */
export function navigationForFunctionalities(functionalities) {
  const groups = []
  if (hasFunctionality(functionalities, FunctionalityCodes.MAP_VIEW)) {
    const mapItems = [item('filters', 'Map Filters', 'layers'), item('extent', 'Home Extent', 'extent')]
    groups.push({ id: 'tools', label: 'Tools', items: mapItems })
  }

  return groups
}

/** Application-menu sections, gated by functionality. */
export function sectionsForFunctionalities(functionalities) {
  const sections = []
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_SCENARIO)) {
    sections.push({ id: 'scenario', kicker: 'Exercise', label: 'Scenario Management', icon: 'chakravyu' })
  }
  if (hasAny(functionalities, FunctionalityCodes.VIEW_SCENARIO, FunctionalityCodes.MANAGE_SCENARIO)) {
    sections.push({
      id: 'scenario-details',
      kicker: 'Exercise',
      label: 'Scenario Details',
      icon: 'chakravyu',
      viewOnly: viewOnlySection(functionalities, FunctionalityCodes.MANAGE_SCENARIO, FunctionalityCodes.VIEW_SCENARIO),
    })
  }
  if (
    hasAny(
      functionalities,
      FunctionalityCodes.MANAGE_SCENARIO,
      FunctionalityCodes.MANAGE_RM_DIRECTIVES,
      FunctionalityCodes.VIEW_RM_DIRECTIVES,
    )
  ) {
    sections.push({
      id: 'rm-executive-directives',
      kicker: 'Exercise',
      label: 'RM Executive Directives',
      icon: 'plans',
      viewOnly: viewOnlySection(functionalities, FunctionalityCodes.MANAGE_RM_DIRECTIVES, FunctionalityCodes.VIEW_RM_DIRECTIVES),
    })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_GAME)) {
    sections.push({ id: 'game', kicker: 'Exercise', label: 'Game Management', icon: 'dice' })
  }
  if (
    hasAny(
      functionalities,
      FunctionalityCodes.MANAGE_GAME,
      FunctionalityCodes.MANAGE_NATIONAL_AIM,
      FunctionalityCodes.VIEW_NATIONAL_AIM,
    )
  ) {
    sections.push({
      id: 'national-terrain',
      kicker: 'Exercise',
      label: 'National and Military Aim',
      icon: 'layers',
      viewOnly: viewOnlySection(functionalities, FunctionalityCodes.MANAGE_NATIONAL_AIM, FunctionalityCodes.VIEW_NATIONAL_AIM),
    })
  }
  if (
    hasAny(
      functionalities,
      FunctionalityCodes.MANAGE_COSC_INSTRUCTIONS,
      FunctionalityCodes.VIEW_COSC_INSTRUCTIONS,
    )
  ) {
    sections.push({
      id: 'cosc-instructions',
      kicker: 'Exercise',
      label: 'COSC Instructions',
      icon: 'plans',
      viewOnly: viewOnlySection(functionalities, FunctionalityCodes.MANAGE_COSC_INSTRUCTIONS, FunctionalityCodes.VIEW_COSC_INSTRUCTIONS),
    })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_THEATRE_INSTRUCTIONS)) {
    sections.push({ id: 'theatre-instructions', kicker: 'Exercise', label: 'Theatre Instructions', icon: 'plans' })
  }
  if (hasAny(functionalities, FunctionalityCodes.MANAGE_VA_VP, FunctionalityCodes.VIEW_VA_VP)) {
    sections.push({
      id: 'vulnerabilities',
      kicker: 'VA / VP',
      label: 'VA / VP',
      icon: 'layers',
      viewOnly: viewOnlySection(functionalities, FunctionalityCodes.MANAGE_VA_VP, FunctionalityCodes.VIEW_VA_VP),
    })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_MAP)) {
    sections.push({ id: 'map-servers', kicker: 'Map', label: 'Map Servers', icon: 'settings' })
    sections.push({ id: 'map-layers', kicker: 'Map', label: 'Edit Layers', icon: 'layers' })
    sections.push({ id: 'map-publish', kicker: 'Map', label: 'Publish Layers', icon: 'layers' })
    sections.push({ id: 'map-import', kicker: 'Map', label: 'Import GeoServer', icon: 'layers' })
    sections.push({ id: 'map-styles', kicker: 'Map', label: 'Styles', icon: 'themes' })
  }
  if (canOpenOrbat(functionalities)) sections.push({ id: 'orbat', kicker: 'ORBAT', label: 'ORBAT', icon: 'orbat' })
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_SIDES)) {
    sections.push({ id: 'teams', kicker: 'Standard Data', label: 'Sides', icon: 'teams' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_NODE_TYPES)) {
    sections.push({ id: 'node-types', kicker: 'Standard Data', label: 'Node Types', icon: 'table' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_AIR)) {
    sections.push({ id: 'air', kicker: 'Standard Data', label: 'Air', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_LAND)) {
    sections.push({ id: 'land', kicker: 'Standard Data', label: 'Land', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_NAVAL)) {
    sections.push({ id: 'naval', kicker: 'Standard Data', label: 'Naval', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_LRV)) {
    sections.push({ id: 'lrv', kicker: 'Standard Data', label: 'LRV', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_RADAR)) {
    sections.push({ id: 'radars', kicker: 'Standard Data', label: 'Radar', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_SAGW)) {
    sections.push({ id: 'sagw', kicker: 'Standard Data', label: 'SAGW', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_UAV)) {
    sections.push({ id: 'uav', kicker: 'Standard Data', label: 'UAV', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_UCAV)) {
    sections.push({ id: 'ucav', kicker: 'Standard Data', label: 'UCAV', icon: 'orbat' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_USERS)) {
    sections.push({ id: 'users', kicker: 'Access', label: 'Users', icon: 'users' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_ROLES)) {
    sections.push({ id: 'roles', kicker: 'Access', label: 'Roles', icon: 'roles' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.VIEW_AUDIT)) {
    sections.push({ id: 'audit', kicker: 'Records', label: 'Audit', icon: 'sessions' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_ICONS)) {
    sections.push({ id: 'icons', kicker: 'Records', label: 'Assets', icon: 'table' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_THEMES)) {
    sections.push({ id: 'themes', kicker: 'Records', label: 'Themes', icon: 'themes' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_ENUMS)) {
    sections.push({ id: 'enums', kicker: 'Records', label: 'Enum Management', icon: 'table' })
  }
  if (hasFunctionality(functionalities, FunctionalityCodes.MAP_VIEW)) {
    sections.push({ id: 'file-editor', kicker: 'Tools', label: 'File Editor', icon: 'file-editor' })
  }
  return sections
}

/** Application-menu sections that open in the work window over the map. */
export const SECTION_ROUTE = Object.freeze({
  scenario: '/exercise/scenarios',
  'scenario-details': '/exercise/scenario-details',
  'rm-executive-directives': '/exercise/rm-executive-directives',
  'cosc-instructions': '/exercise/cosc-instructions',
  'theatre-instructions': '/exercise/theatre-instructions',
  game: '/exercise/games',
  'national-terrain': '/exercise/national-terrain',
  vulnerabilities: '/va-vp',
  'map-servers': '/map/servers',
  'map-layers': '/map/layers',
  'map-publish': '/map/publish',
  'map-import': '/map/import',
  'map-layer-groups': '/map/layers',
  'map-styles': '/map/styles',
  'map-settings': '/map/servers',
  'map-publish-jobs': '/map/publish/jobs',
  teams: '/standard/teams',
  themes: '/standard/themes',
  'node-types': '/standard/node-types',
  enums: '/standard/enums',
  air: '/standard/air',
  land: '/standard/land',
  naval: '/standard/naval',
  lrv: '/standard/lrv',
  radars: '/standard/radars',
  sagw: '/standard/sagw',
  uav: '/standard/uav',
  ucav: '/standard/ucav',
  misc: '/standard/misc',
  audit: '/records/audit',
  users: '/access/users',
  roles: '/access/roles',
  icons: '/records/icons',
  'file-editor': '/tools/file-editor',
  messenger: '/demo/messenger',
})

const SECTION_TITLE = Object.freeze({
  scenario: 'Scenario Management',
  'scenario-details': 'Scenario Details',
  'rm-executive-directives': 'RM Executive Directives',
  'cosc-instructions': 'COSC Instructions',
  'theatre-instructions': 'Theatre Instructions',
  game: 'Game Management',
  'national-terrain': 'National and Military Aim',
  vulnerabilities: 'VA / VP',
  'map-servers': 'Map Servers',
  'map-layers': 'Edit Layers',
  'map-publish': 'Publish Layers',
  'map-import': 'Import GeoServer',
  'map-layer-groups': 'Layer Groups',
  'map-styles': 'Styles',
  'map-settings': 'Map Servers',
  'map-publish-jobs': 'Publish Jobs',
  teams: 'Sides',
  themes: 'Themes',
  'node-types': 'Node Types',
  enums: 'Enum Management',
  air: 'Air Standard Data',
  land: 'Land Standard Data',
  naval: 'Naval Standard Data',
  lrv: 'LRV Standard Data',
  radars: 'Radar Standard Data',
  sagw: 'SAGW Standard Data',
  uav: 'UAV Standard Data',
  ucav: 'UCAV Standard Data',
  misc: 'Miscellaneous Standard Data',
  audit: 'Audit',
  users: 'Users',
  roles: 'Roles',
  icons: 'Assets',
  'file-editor': 'File Editor',
  messenger: 'Internal Messenger',
})

const MISC_CATALOGUE_ROUTES = Object.freeze(['lrv', 'radars', 'sagw', 'uav', 'ucav'])

/** Old Miscellaneous URLs keep the work window framed until they redirect. */
function sectionFromMiscPath(pathname, search = '') {
  if (pathname !== '/standard/misc' && !pathname.startsWith('/standard/misc/')) return null
  const editor = pathname.match(/^\/standard\/misc\/(lrv|radars|sagw|uav|ucav)(?:\/|$)/)
  const tab = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('tab')
  const id = editor?.[1] || (MISC_CATALOGUE_ROUTES.includes(tab) ? tab : 'lrv')
  return { id, title: SECTION_TITLE[id] }
}

/** The work-window section for a path, or null when the map is showing on its own. */
export function sectionFromPath(pathname, search = '') {
  // Groups are edited under Map Layers (no separate tab); keep the work window open.
  if (pathname === '/map/layer-groups' || pathname.startsWith('/map/layer-groups/')) {
    return { id: 'map-layers', title: SECTION_TITLE['map-layers'] }
  }
  const misc = sectionFromMiscPath(pathname, search)
  if (misc) return misc
  const match = Object.entries(SECTION_ROUTE).find(
    ([, route]) => pathname === route || pathname.startsWith(`${route}/`),
  )
  if (!match) return null
  return { id: match[0], title: SECTION_TITLE[match[0]] }
}

/** Which tool panel an application-menu section opens (dock panels). */
export const SECTION_PANEL = Object.freeze({
  orbat: 'orbat',
})
