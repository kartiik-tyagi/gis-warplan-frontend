import { z } from 'zod'
import { logger } from '../lib/logger'
import { ApiError } from './errors'
import { get, patch, post } from './http'
import { setIdentity, setRemote } from './directoryRemote'
import { themeFromEntity } from './mappers'
import { buildSession } from './session'
import { clearToken, getToken, setToken } from './tokenStore'
export { ApiError } from './errors'

const themeSchema = z.object({
  mode: z.enum(['dark', 'light']),
  primary: z.string(),
  primaryContrast: z.string(),
  secondary: z.string(),
  secondaryContrast: z.string(),
  backgroundDefault: z.string(),
  backgroundPaper: z.string(),
  textPrimary: z.string(),
  textSecondary: z.string(),
  textDisabled: z.string(),
  divider: z.string(),
  error: z.string(),
  errorContrast: z.string(),
  warning: z.string(),
  warningContrast: z.string(),
  success: z.string(),
  successContrast: z.string(),
  info: z.string(),
  infoContrast: z.string(),
  fontFamily: z.string(),
  fontWeightLight: z.number(),
  fontWeightRegular: z.number(),
  fontWeightMedium: z.number(),
  fontWeightBold: z.number(),
  borderRadius: z.number(),
})

const namedThemeSchema = themeSchema.extend({
  id: z.string(),
  name: z.string(),
  family: z.string(),
})

const userSchema = z.object({
  id: z.string(),
  title: z.string(),
  role: z.string(),
  service: z.string(),
  avatarUrl: z.string(),
  iconPath: z.string().optional(),
})

const filterMemberSchema = z.object({
  id: z.string(),
  label: z.string(),
  layers: z.string(),
  base: z.boolean(),
  transparent: z.boolean(),
  visible: z.boolean(),
  opacity: z.number().optional(),
  minZoom: z.number().nullable().optional(),
  maxZoom: z.number().nullable().optional(),
  sortOrder: z.number().optional(),
  footprintEnabled: z.boolean().optional(),
  footprintMinZoom: z.number().nullable().optional(),
  footprintMaxZoom: z.number().nullable().optional(),
  footprintIcon: z.string().nullable().optional(),
  footprintPoints: z.array(z.object({
    lon: z.number(),
    lat: z.number(),
    west: z.number().optional(),
    south: z.number().optional(),
    east: z.number().optional(),
    north: z.number().optional(),
  }).passthrough()).optional(),
  cqlFilter: z.string().optional(),
  cqlTemplate: z.string().optional(),
  viewParams: z.string().optional(),
  sideIds: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]).optional(),
  layerId: z.number().nullable().optional(),
  wmsUrl: z.string().optional(),
  wmtsUrl: z.string().optional(),
  styleName: z.string().optional(),
  defaultStyle: z.string().optional(),
  format: z.string().optional(),
  wmtsAvailable: z.boolean().nullable().optional(),
  queryable: z.boolean().optional(),
  west: z.number().nullable().optional(),
  south: z.number().nullable().optional(),
  east: z.number().nullable().optional(),
  north: z.number().nullable().optional(),
})

const filterSchema = z.object({
  id: z.string(),
  label: z.string(),
  group: z.string(),
  layers: z.string(),
  base: z.boolean(),
  transparent: z.boolean(),
  visible: z.boolean(),
  kind: z.enum(['group', 'layer']).optional(),
  groupCode: z.string().optional(),
  renderMode: z.enum(['group', 'members']).optional(),
  opacity: z.number().optional(),
  minZoom: z.number().nullable().optional(),
  maxZoom: z.number().nullable().optional(),
  sortOrder: z.number().optional(),
  geoGroup: z.boolean().optional(),
  footprintEnabled: z.boolean().optional(),
  footprintMinZoom: z.number().nullable().optional(),
  footprintMaxZoom: z.number().nullable().optional(),
  footprintIcon: z.string().nullable().optional(),
  footprintPoints: z.array(z.object({
    lon: z.number(),
    lat: z.number(),
    west: z.number().optional(),
    south: z.number().optional(),
    east: z.number().optional(),
    north: z.number().optional(),
  }).passthrough()).optional(),
  members: z.array(filterMemberSchema).optional(),
  cqlFilter: z.string().optional(),
  cqlTemplate: z.string().optional(),
  viewParams: z.string().optional(),
  sideIds: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]).optional(),
  layerId: z.number().nullable().optional(),
  wmsUrl: z.string().optional(),
  wmtsUrl: z.string().optional(),
  styleName: z.string().optional(),
  defaultStyle: z.string().optional(),
  format: z.string().optional(),
  wmtsAvailable: z.boolean().nullable().optional(),
  queryable: z.boolean().optional(),
  west: z.number().nullable().optional(),
  south: z.number().nullable().optional(),
  east: z.number().nullable().optional(),
  north: z.number().nullable().optional(),
})

const loginContextSchema = z.object({
  applicationName: z.string(),
  exerciseTitle: z.string(),
  logoUrl: z.string().nullable().optional(),
  faviconUrl: z.string().nullable().optional(),
  loginBackgroundUrl: z.string().nullable().optional(),
  activeUsers: z.array(z.object({ id: z.union([z.number(), z.string()]), name: z.string() })).min(1),
  loginTheme: z.object({
    id: z.union([z.number(), z.string()]),
    name: z.string(),
    description: z.string().nullable().optional(),
    defaultTheme: z.boolean(),
    configJson: z.record(z.any()).nullable().optional(),
  }),
})

const meSchema = z.object({
  userId: z.number(),
  name: z.string(),
  roleCodes: z.array(z.string()),
  administeredSideId: z.number().nullable(),
  homeSideId: z.number().nullable().optional(),
  iconPath: z.string().nullable().optional(),
  standardOrbatId: z.number().nullable(),
  standardNodeId: z.string().nullable(),
  playingOrbatId: z.number().nullable(),
  playingNodeId: z.string().nullable(),
  canWork: z.boolean(),
  workBlockedReason: z.string().nullable().optional(),
  activeScenarioId: z.number().nullable().optional(),
  activeGameId: z.number().nullable().optional(),
  activeGameName: z.string().nullable().optional(),
})

const sessionSchema = z.object({
  profile: userSchema,
  theme: namedThemeSchema,
  themes: z.array(namedThemeSchema).min(1),
  canSelectTheme: z.boolean(),
  // Scenarios and games are only readable with MANAGE_SCENARIO / MANAGE_GAME, so they may be empty.
  scenarios: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })),
  selectedScenarioId: z.string(),
  activeScenarioId: z.string(),
  activeGame: z.object({ id: z.string(), name: z.string() }),
  games: z.array(z.object({
    id: z.string(),
    name: z.string(),
    open: z.boolean(),
    scenarioId: z.string().optional(),
    active: z.boolean().optional(),
    dateTime: z.string().optional(),
    sunrise: z.string().optional(),
    sunset: z.string().optional(),
    moonphases: z.string().optional(),
    description: z.string().optional(),
  })),
  navigation: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        items: z.array(z.object({ id: z.string(), label: z.string(), icon: z.string() })).min(1),
      }),
    )
    .min(1),
  sections: z.array(z.object({ id: z.string(), kicker: z.string(), label: z.string(), icon: z.string() })),
  resources: z.array(z.object({ id: z.string(), name: z.string(), detail: z.string(), status: z.string() })),
  plans: z.array(z.object({ id: z.string(), name: z.string(), detail: z.string(), status: z.string() })),
  // Empty when map catalog is not configured yet (fresh install — no map seed).
  filters: z.array(filterSchema),
  phases: z.array(z.object({ id: z.string(), label: z.string(), filterIds: z.array(z.string()) })).default([]),
  canSelectScenario: z.boolean(),
  canSelectGame: z.boolean(),
  canControlGame: z.boolean(),
  mapView: z.object({
    latitude: z.number(),
    longitude: z.number(),
    zoom: z.number(),
    minZoom: z.number(),
    maxZoom: z.number(),
    dataCrs: z.string().optional(),
    viewCrs: z.string().optional(),
  }),
  // Empty until map home centers are configured (fresh install has none).
  plannedCenters: z.array(z.object({
    id: z.string(),
    name: z.string(),
    latitude: z.number(),
    longitude: z.number(),
  })),
  mapService: z.string(),
  mapTileUrl: z.string().optional(),
  clockStart: z.string(),
  applicationName: z.string().min(1),
  logoUrl: z.string().optional(),
  faviconUrl: z.string().optional(),
  exerciseTitle: z.string(),
  classification: z.string(),
  demoMode: z.boolean(),
  functionalities: z.array(z.string()),
  me: meSchema,
})

/**
 * Public bootstrap for the login screen. No fixture fallback — backend must answer.
 */
export async function getLoginContext() {
  const remote = await get('/auth/login-context', undefined, { auth: false })
  const parsed = loginContextSchema.safeParse(remote)
  if (!parsed.success) {
    logger.error('login_context.invalid', {
      issues: parsed.error.issues.slice(0, 3).map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    })
    throw new ApiError('The login context from the server is not valid.', 'UNAVAILABLE')
  }
  const theme = themeFromEntity(parsed.data.loginTheme)
  return {
    applicationName: parsed.data.applicationName,
    exerciseTitle: parsed.data.exerciseTitle,
    logoUrl: parsed.data.logoUrl || '',
    faviconUrl: parsed.data.faviconUrl || '',
    loginBackgroundUrl: parsed.data.loginBackgroundUrl || '',
    systemName: parsed.data.applicationName,
    classification: 'EXERCISE',
    purpose: 'Authorised users only',
    accessNotice: 'Select your account to sign in',
    backgroundImage: parsed.data.loginBackgroundUrl || '',
    theme,
    users: parsed.data.activeUsers.map((user) => ({
      id: String(user.name),
      numericId: user.id,
      title: user.name,
      name: user.name,
      role: '',
      service: '',
      avatarUrl: '',
    })),
  }
}

function validate(session) {
  const parsed = sessionSchema.safeParse(session)
  if (!parsed.success) {
    logger.error('session.invalid', {
      issues: parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    })
    throw new ApiError('The user profile could not be read.', 'VALIDATION')
  }
  setIdentity({ userId: parsed.data.profile.id, functionalities: parsed.data.functionalities })
  return parsed.data
}

async function sessionFromMe(me) {
  if (!me || typeof me !== 'object') throw new ApiError('The user profile could not be read.', 'VALIDATION')
  return validate(await buildSession(me))
}

export async function login({ userId, password }) {
  try {
    const name = String(userId || '').trim()
    if (!name) throw new ApiError('Enter the user name.', 'VALIDATION')
    if (!password) throw new ApiError('Enter the access password.', 'VALIDATION')
    const result = await post('/auth/login', { name, password }, { auth: false })
    if (!result?.token) throw new ApiError('The service did not return a session.', 'BAD_RESPONSE')
    setToken(result.token)
    try {
      return await sessionFromMe(result.me)
    } catch (error) {
      clearToken()
      setIdentity(null)
      throw error
    }
  } catch (error) {
    logger.warn('auth.rejected', { userId: userId || null, code: error?.code || 'UNKNOWN' })
    throw error
  }
}

/** Rebuilds the session from the stored token. The argument is kept for compatibility and ignored. */
export async function resumeSession() {
  try {
    if (!getToken()) throw new ApiError('The saved session is not valid.', 'SESSION')
    const me = await get('/auth/me')
    return await sessionFromMe(me)
  } catch (error) {
    if (error?.code === 'UNAUTHORIZED') clearToken()
    setIdentity(null)
    logger.warn('session.restore_rejected', { code: error?.code || 'UNKNOWN' })
    throw error
  }
}

export async function logout() {
  const token = getToken()
  clearToken()
  setIdentity(null)
  setRemote(null)
  if (!token) return
  try {
    await post('/auth/logout', undefined, { token })
  } catch (error) {
    logger.info('auth.logout_unconfirmed', { code: error?.code || 'UNKNOWN' })
  }
}

export async function refreshSession() {
  const me = await get('/auth/me')
  return sessionFromMe(me)
}

export async function setApexTheme({ themeId }) {
  try {
    const id = Number(themeId)
    if (!Number.isFinite(id)) throw new ApiError('That theme is not in the catalog.', 'NOT_FOUND')
    await patch('/users/me/theme', { themeId: id })
    const entity = await get(`/themes/${id}`)
    logger.info('theme.changed', { themeId })
    return themeFromEntity(entity)
  } catch (error) {
    logger.warn('theme.rejected', { themeId: themeId || null, code: error?.code || 'UNKNOWN' })
    throw error
  }
}

function exerciseDelta(session) {
  return {
    scenarios: session.scenarios,
    games: session.games,
    activeGame: session.activeGame,
  }
}

export async function changeScenario({ scenarioId }) {
  try {
    if (!scenarioId) {
      await post('/scenarios/deactivate')
      const session = await refreshSession()
      return { activeScenarioId: '', name: '', ...exerciseDelta(session) }
    }
    const scenario = await post(`/scenarios/${scenarioId}/activate`)
    const session = await refreshSession()
    return { activeScenarioId: String(scenario.id), name: scenario.name, ...exerciseDelta(session) }
  } catch (error) {
    logger.warn('scenario.change_rejected', { scenarioId: scenarioId || null, code: error?.code || 'UNKNOWN' })
    throw error
  }
}

export async function changeGame({ gameId }) {
  try {
    if (!gameId) {
      await post('/games/deactivate')
      const session = await refreshSession()
      return {
        activeGameId: '',
        name: '',
        activeScenarioId: session.activeScenarioId,
        ...exerciseDelta(session),
      }
    }
    const game = await post(`/games/${gameId}/activate`)
    const session = await refreshSession()
    return {
      activeGameId: String(game.id),
      name: game.name,
      activeScenarioId: session.activeScenarioId,
      ...exerciseDelta(session),
    }
  } catch (error) {
    logger.warn('game.change_rejected', { gameId: gameId || null, code: error?.code || 'UNKNOWN' })
    throw error
  }
}

export {
  addComment,
  closeReplay,
  connectStream,
  createFeature,
  createGraphic,
  deleteCatalogue,
  deleteFeature,
  deleteGraphic,
  deleteRecording,
  deleteRole,
  deleteSide,
  deleteUser,
  discardRecording,
  disconnectStream,
  exportPlan,
  extendFeature,
  loadReplay,
  loadWorkbench,
  promoteGraphic,
  redoPlanning,
  resetMapViews,
  saveMapView,
  saveRecording,
  saveRole,
  saveRoute,
  assignUserSide,
  saveSide,
  saveUser,
  saveZone,
  seekReplay,
  seekScenario,
  setAlertMuted,
  setFlag,
  setLayerOpacity,
  setLayerOpacities,
  setPlanView,
  setReplayPlaying,
  setScenarioPlaying,
  setSimulation,
  shareGraphic,
  startRecording,
  stepReplay,
  stopRecording,
  subscribeWorkbench,
  undoPlanning,
  updateBasemap,
  updateFeature,
  updateGraphic,
  updatePassword,
  updateStream,
} from './directory'
