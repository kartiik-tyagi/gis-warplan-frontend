import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Checkbox,
  FormControlLabel,
  Menu,
  MenuItem,
  Stack,
  Switch,
  Typography,
} from '@mui/material'
import AccountTreeIcon from '@mui/icons-material/AccountTree'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import UndoIcon from '@mui/icons-material/Undo'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { hasAny } from '../../shared/auth/access'
import { isAdministrator, isSideBound, primarySideId } from '../../shared/auth/sessionScope'
import { rolesForAssignmentPicker } from '../../shared/auth/rolePicker'
import { get, post, put } from '../../shared/api/http'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { PagedTabBar } from '../../shared/ui/PagedTabBar'
import { roundCoordinate } from '../../shared/map/useLocationPick'
import * as directoryApi from '../../shared/api/client'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { useDirectoryStore } from '../directory/useDirectoryStore'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import * as api from './orbatApi'
import { ForceDialog, MarkAsUserDialog, PlayingSideDialog } from './OrbatDialogs'
import { asTheme } from '../admin/themeChoices'
import { NodeFormDialog } from './NodeFormDialog'
import { childAllowed, placementReason, subtreePlacementError } from './nodeRules'
import { OrbatMapChrome } from './OrbatMapChrome'
import { OrbatTypePalette } from './OrbatTypePalette'
import { refreshSituation } from '../situation/useSituation'
import { setOpenPlayingOrbat, setOpenStandardOrbat } from '../../shared/realtime/documentRegistry'
import { useOrbatPicture } from './useOrbatPicture'
import { themeFromEntity } from '../../shared/api/mappers'
import { applySideIconColor } from '../../shared/icons/iconTheme'
import { createAppTheme } from '../../shared/theme/createAppTheme'
import { SIDE_ICON_COLOR_FALLBACK } from '../../shared/ui/SideIconColorField'
import { OrbatTree } from './OrbatTree'
import { addChild, canReparent, descendantIds, diffNodes, indexNodes, mergeNodeChanges, nodesOf, removeSubtree, reparent, sameNodes, sameValue, updateNode } from './orbatDoc'
import { subscribeOrbatChanges } from '../../shared/realtime/documentRegistry'
import { AirAllotmentPanel } from '../air/AirAllotmentPanel'
import {
  AIRBASE_CODE,
  airFromMetadata,
  allottedAircraftAtBase,
  assertAllotmentsFitCapacity,
  emptyAirBook,
  metadataWithAir,
  validateAirBook,
} from '../air/airModel'
import { arsenalFromMetadata, emptyArsenal, promoteAirWeaponsToArsenal } from '../arsenal/arsenalModel'
import { emptyLandBook, landFromMetadata } from '../land/landModel'
import { fillMissingNodeResources, syncLandRollups } from '../land/landPotential'
import { weaponsForService, forceServiceIdForBook } from '../arsenal/arsenalModel'
import { emptyNavalBook, navalFromMetadata, syncNavalRollups } from '../naval/navalModel'

function Caption({ children }) {
  return (
    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
      {children}
    </Typography>
  )
}

function statusOf(record) {
  return record?.metadata?.status === 'finalized' ? 'finalized' : 'draft'
}

/** Shares the row and wraps to the full width on a narrow panel. */
const fieldGrow = {
  flex: '1 1 12rem',
  minWidth: 0,
  maxWidth: '100%',
  width: 'auto',
}

function themeForSide(themes, side) {
  const row = themes.find((theme) => String(theme.id) === String(side?.themeId))
  if (!row) return null
  return applySideIconColor(createAppTheme(themeFromEntity(row)), side?.colour)
}

function decoratePictureNodes(nodes, airBook, nodeTypes, colour, iconTheme, ownerKey) {
  return nodes.map((node) => {
    const type = nodeTypes.get(node.nodeTypeId) || nodeTypes.get(Number(node.nodeTypeId))
    const airAllotted = type?.code === AIRBASE_CODE ? allottedAircraftAtBase(airBook, node.id) : 0
    return {
      ...node,
      iconPath: node.iconPath || type?.iconPath || '',
      airAllotted: airAllotted || undefined,
      isAirbase: type?.code === AIRBASE_CODE,
      colour,
      iconTheme,
      ownerKey,
    }
  })
}

function AllSidesToggle({ total, selectedCount, disabled, onSelectAll, onDeselectAll }) {
  const all = total > 0 && selectedCount === total
  const some = selectedCount > 0 && !all
  return (
    <FormControlLabel
      control={(
        <Checkbox
          size="small"
          checked={all}
          indeterminate={some}
          disabled={disabled}
          onChange={(_, checked) => (checked ? onSelectAll() : onDeselectAll())}
        />
      )}
      label={all ? 'All Sides' : some ? `${selectedCount} of ${total}` : 'All Sides'}
      sx={{
        flexShrink: 0,
        mr: 0.5,
        ml: 0,
        gap: 0.25,
        '& .MuiFormControlLabel-label': { fontSize: 12, fontWeight: 650, lineHeight: 1.2 },
      }}
    />
  )
}

export default function OrbatPanel() {
  // The map owns add, hover, and right-click. This panel is the tree.
  const session = useSessionStore((state) => state.session)
  const push = useToastStore((state) => state.push)
  const functionalities = session?.functionalities
  const userId = session?.profile?.id

  const sideScoped = isSideBound(session) || (
    (session?.me?.roleCodes || []).includes('SIDE_ADMINISTRATOR') && !isAdministrator(session)
  )
  const boundSideId = primarySideId(session)
  const canViewOrbat = hasFunctionality(functionalities, FunctionalityCodes.VIEW_ORBAT)
  const canStandard = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_STANDARD_ORBAT)
  const canAir = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_AIR)
  // Side Apex is side-scoped so cannot create sides; viewers never get Manage standard ORBAT.
  const canCreateForce = canStandard && !sideScoped
  const canMark = hasFunctionality(functionalities, FunctionalityCodes.MARK_AS_USER)
  const canPlaying = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_PLAYING_ORBAT)
  const canAlliance = hasFunctionality(functionalities, FunctionalityCodes.MANAGE_ALLIANCE)
  const showStandard = canStandard || canViewOrbat || canAir || canMark || hasAny(functionalities, FunctionalityCodes.MANAGE_USERS)
  const showPlaying = canPlaying || canAlliance || canViewOrbat

  const [tab, setTab] = useState(showStandard ? 'standard' : 'playing')
  const [sides, setSides] = useState(null)
  const [nodeTypes, setNodeTypes] = useState(() => new Map())
  const [unitLevels, setUnitLevels] = useState([])
  const [roles, setRoles] = useState(EMPTY_LIST)
  const [themes, setThemes] = useState(EMPTY_LIST)
  const [scenarios, setScenarios] = useState(session?.scenarios || EMPTY_LIST)
  const [markedNodes, setMarkedNodes] = useState(() => new Map())

  const [sideId, setSideId] = useState('')
  const [visibleSideIds, setVisibleSideIds] = useState(EMPTY_LIST)
  const [scenarioId, setScenarioId] = useState(session?.activeScenarioId || '')
  const [games, setGames] = useState(() => (session?.games || EMPTY_LIST).filter((item) => item.scenarioId === (session?.activeScenarioId || '')))
  const [gameId, setGameId] = useState(session?.activeGame?.id || '')
  const [orbats, setOrbats] = useState(EMPTY_LIST)
  const [alliances, setAlliances] = useState(EMPTY_LIST)
  const [orbatId, setOrbatId] = useState('')
  const [visibleOrbatIds, setVisibleOrbatIds] = useState(EMPTY_LIST)
  const [standardCatalog, setStandardCatalog] = useState(() => ({}))
  const sideSelectionReady = useRef(false)
  const playingSelectionReady = useRef(false)
  const lastPlayingGame = useRef('')

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')

  const [nodes, setNodes] = useState(EMPTY_LIST)
  const [airBook, setAirBook] = useState(emptyAirBook)
  const [landBook, setLandBook] = useState(emptyLandBook)
  const [navalBook, setNavalBook] = useState(emptyNavalBook)
  const [arsenalBook, setArsenalBook] = useState(emptyArsenal)
  const [landUnitTypeOptions, setLandUnitTypeOptions] = useState(EMPTY_LIST)
  const [forceServices, setForceServices] = useState(EMPTY_LIST)
  const [sideLandBooks, setSideLandBooks] = useState({})
  const [airViewNodeId, setAirViewNodeId] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [expanded, setExpanded] = useState(() => new Set())
  const knownRoots = useRef(new Set())
  const partialVersions = useRef(new Set())
  // The record whose nodes are currently held in the local edit copy.
  const [nodesRecordKey, setNodesRecordKey] = useState('')
  const [menu, setMenu] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [discard, setDiscard] = useState(null)

  const standard = sideId ? standardCatalog[sideId] : undefined
  const record = tab === 'standard' ? standard : orbats.find((item) => String(item.id) === orbatId) || null
  const serverNodes = useMemo(() => nodesOf(record?.orbatJson), [record])
  const landBySide = useMemo(() => {
    const next = { ...sideLandBooks }
    if (tab === 'standard' && sideId && record) {
      next[String(sideId)] = {
        ...(next[String(sideId)] || {}),
        land: landFromMetadata(record.metadata),
        arsenal: arsenalFromMetadata(record.metadata),
        naval: navalFromMetadata(record.metadata),
      }
    }
    Object.entries(standardCatalog).forEach(([id, row]) => {
      if (tab === 'standard' && String(id) === String(sideId)) return
      if (!row?.metadata) return
      next[String(id)] = {
        land: landFromMetadata(row.metadata),
        arsenal: arsenalFromMetadata(row.metadata),
        naval: navalFromMetadata(row.metadata),
      }
    })
    return next
  }, [sideLandBooks, standardCatalog, tab, sideId, record])
  const landWeaponsBySide = useMemo(() => {
    const landServiceId = forceServiceIdForBook(forceServices, 'LAND')
    const next = {}
    Object.entries(landBySide).forEach(([id, books]) => {
      next[id] = weaponsForService(books.arsenal, landServiceId)
    })
    return next
  }, [landBySide, forceServices])
  const prepareLandNodes = useCallback((list) => {
    if (!nodeTypes.size) return list
    const fallback = tab === 'standard' ? sideId : record?.sideId
    const filled = fillMissingNodeResources(list, nodeTypes, forceServices, landBySide, fallback)
    const fallbackBooks = landBySide[String(fallback ?? '')] || {}
    const navalSynced = syncNavalRollups(filled, fallbackBooks.naval || navalFromMetadata(record?.metadata), fallbackBooks.arsenal, nodeTypes)
    return syncLandRollups(navalSynced, fallbackBooks.land, fallbackBooks.arsenal, nodeTypes, {
      forceServices,
      landBySide,
    })
  }, [nodeTypes, forceServices, landBySide, tab, sideId, record])
  const baselineNodes = useMemo(() => prepareLandNodes(serverNodes), [prepareLandNodes, serverNodes])
  const serverAir = useMemo(() => airFromMetadata(record?.metadata), [record])
  const airDirty = tab === 'standard' && !sameValue(airBook, serverAir)
  const dirty = Boolean(record) && (!sameNodes(nodes, baselineNodes) || airDirty)
  const status = statusOf(record)
  const canRevise = tab === 'playing' && (canPlaying || canAlliance) && Boolean(record)
  const canEdit = tab === 'standard' ? canStandard && Boolean(record) : canRevise && status !== 'finalized'
  const canEditAir = tab === 'standard' && canAir && Boolean(record)
  const [editMode, setEditMode] = useState(true)
  const [autoSave, setAutoSave] = useState(true)
  const [autoSaveStatus, setAutoSaveStatus] = useState('')
  const editable = canEdit && editMode
  const airEditable = canEditAir && (canEdit ? editMode : true)

  useEffect(() => {
    setEditMode(true)
  }, [tab, sideId, orbatId])

  const sidesById = useMemo(() => new Map((sides || []).map((side) => [side.id, side])), [sides])
  const sideRows = useMemo(() => (sides || []).filter((side) => side.kind === 'side'), [sides])
  const takenSideIds = useMemo(() => {
    const ids = new Set(orbats.map((item) => Number(item.sideId)))
    alliances.forEach((item) => (item.memberSideIds || []).forEach((id) => ids.add(Number(id))))
    return ids
  }, [alliances, orbats])
  const freeCountries = useMemo(
    () => sideRows.filter((side) => !takenSideIds.has(Number(side.id))),
    [sideRows, takenSideIds],
  )
  const index = useMemo(() => indexNodes(nodes), [nodes])
  const selected = index.byId.get(selectedId) || null
  const userByNode = useMemo(() => markedNodes, [markedNodes])

  const guard = (action) => {
    if (dirty) setDiscard({ run: action })
    else action()
  }

  // Reference data
  useEffect(() => {
    let live = true
    const soft = (promise, apply) =>
      promise.then((value) => live && apply(value)).catch(() => {})
    api
      .listSides()
      .then((rows) => {
        if (!live) return
        setSides(rows)
        const countries = rows.filter((side) => side.kind === 'side')
        const own = countries.find((side) => String(side.id) === String(boundSideId || session?.me?.administeredSideId))
        const ids = countries.map((side) => String(side.id))
        const preferred = String((own || countries[0])?.id ?? '')
        setSideId((current) => (current && ids.includes(current) && !sideScoped ? current : preferred))
        setVisibleSideIds((current) => {
          if (sideScoped && preferred) {
            sideSelectionReady.current = true
            return [preferred]
          }
          if (!sideSelectionReady.current) {
            sideSelectionReady.current = true
            return ids
          }
          const allowed = new Set(ids)
          const kept = current.filter((id) => allowed.has(id))
          const added = ids.filter((id) => !current.includes(id))
          return [...kept, ...added]
        })
      })
      .catch((error) => live && setLoadError(error?.message || 'The sides could not be loaded.'))
    soft(api.listNodeTypes(), (rows) => setNodeTypes(new Map(rows.map((type) => [type.id, type]))))
    soft(get('/unit-level-types'), (rows) => setUnitLevels(Array.isArray(rows) ? rows : []))
    soft(listEnumChoices('force-service'), (rows) => setForceServices(Array.isArray(rows) ? rows : []))
    if (canMark) soft(api.listRoles(), (rows) => setRoles(rolesForAssignmentPicker(rows)))
    soft(get('/themes'), (rows) => setThemes(rows.map(asTheme)))
    if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_SCENARIO)) {
      soft(api.listScenarios(), (rows) =>
        setScenarios(rows.map((row) => ({ id: String(row.id), name: row.name, active: Boolean(row.active) }))),
      )
    }
    return () => {
      live = false
    }
  }, [boundSideId, canMark, functionalities, session?.me?.administeredSideId, sideScoped])

  useEffect(() => {
    let live = true
    get('/sides')
      .then(async (rows) => {
        const countries = (Array.isArray(rows) ? rows : []).filter((side) => side.kind === 'side')
        const entries = await Promise.all(countries.map(async (side) => {
          const standard = await api.getStandardOrbat(side.id).catch(() => null)
          return [String(side.id), {
            land: landFromMetadata(standard?.metadata),
            arsenal: arsenalFromMetadata(standard?.metadata),
            naval: navalFromMetadata(standard?.metadata),
          }]
        }))
        if (live) setSideLandBooks(Object.fromEntries(entries))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    listEnumChoices('land-unit-type', sideId)
      .then((rows) => live && setLandUnitTypeOptions(rows))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [sideId])

  useEffect(() => {
    if (!canMark) return undefined
    const orbatIds = [...new Set(
      (visibleSideIds.length ? visibleSideIds : (sideId ? [sideId] : []))
        .map((id) => standardCatalog[id]?.id)
        .filter(Boolean),
    )]
    if (!orbatIds.length) {
      setMarkedNodes(new Map())
      return undefined
    }
    let live = true
    Promise.all(orbatIds.map((id) => api.listMarkedUsers(id).catch(() => [])))
      .then((lists) => {
        if (!live) return
        const next = new Map()
        lists.flat().forEach((user) => {
          if (user?.standardNodeId) next.set(user.standardNodeId, user)
        })
        setMarkedNodes(next)
      })
    return () => {
      live = false
    }
  }, [canMark, sideId, visibleSideIds, standardCatalog])

  // Standard ORBATs of the selected sides
  const loadStandard = useCallback(async () => {
    const ids = visibleSideIds
    if (!ids.length) return
    setLoading(true)
    setLoadError('')
    try {
      const entries = await Promise.all(ids.map(async (id) => {
        try {
          return [id, await api.getStandardOrbat(id)]
        } catch (error) {
          return [id, error]
        }
      }))
      const failed = entries.find(([, row]) => row instanceof Error)
      setStandardCatalog((current) => {
        const next = { ...current }
        entries.forEach(([id, row]) => {
          if (!(row instanceof Error)) next[id] = row
        })
        return next
      })
      if (failed) setLoadError(failed[1]?.message || 'The standard ORBAT could not be loaded.')
    } catch (error) {
      setLoadError(error?.message || 'The standard ORBAT could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [visibleSideIds])

  useEffect(() => {
    if (tab === 'standard') loadStandard()
  }, [tab, loadStandard])

  // Games of the chosen scenario
  useEffect(() => {
    if (!scenarioId) {
      setGames(EMPTY_LIST)
      setGameId('')
      return undefined
    }
    let live = true
    const fromSession = (session?.games || EMPTY_LIST).filter((item) => item.scenarioId === scenarioId)
    const pick = (rows) => {
      setGames(rows)
      setGameId((current) => {
        if (current && rows.some((row) => row.id === current)) return current
        return (rows.find((row) => row.active) || rows[0])?.id || ''
      })
    }
    api
      .listGames(scenarioId)
      .then((rows) => live && pick(rows.map((row) => ({ id: String(row.id), name: row.name, active: Boolean(row.active), moonphases: row.moonphases || '' }))))
      .catch(() => live && pick(fromSession))
    return () => {
      live = false
    }
  }, [scenarioId, session?.games])

  // Playing ORBATs of the chosen game
  const loadPlaying = useCallback(async (keepId) => {
    if (!gameId) {
      lastPlayingGame.current = ''
      playingSelectionReady.current = false
      setOrbats(EMPTY_LIST)
      setAlliances(EMPTY_LIST)
      setVisibleOrbatIds(EMPTY_LIST)
      return
    }
    if (lastPlayingGame.current !== gameId) {
      lastPlayingGame.current = gameId
      playingSelectionReady.current = false
    }
    setLoading(true)
    setLoadError('')
    try {
      const [rows, allianceRows] = await Promise.all([api.listPlayingOrbats(gameId), api.listAlliances(gameId)])
      setOrbats(rows)
      setAlliances(allianceRows)
      const scopedRows = sideScoped && boundSideId
        ? rows.filter((row) => String(row.sideId) === boundSideId)
        : rows
      const ids = (scopedRows.length ? scopedRows : rows).map((row) => String(row.id))
      setVisibleOrbatIds((current) => {
        if (sideScoped) {
          playingSelectionReady.current = true
          return ids
        }
        if (!playingSelectionReady.current) {
          playingSelectionReady.current = true
          return ids
        }
        const allowed = new Set(ids)
        const kept = current.filter((id) => allowed.has(id))
        const extra = keepId && allowed.has(String(keepId)) && !kept.includes(String(keepId)) ? [String(keepId)] : []
        return [...kept, ...extra]
      })
      setOrbatId((current) => {
        const wanted = keepId ?? current
        if (wanted && rows.some((row) => String(row.id) === String(wanted))) return String(wanted)
        return ids[0] || (rows[0] ? String(rows[0].id) : '')
      })
    } catch (error) {
      setOrbats(EMPTY_LIST)
      setAlliances(EMPTY_LIST)
      setVisibleOrbatIds(EMPTY_LIST)
      setLoadError(error?.message || 'The playing ORBATs could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [boundSideId, gameId, sideScoped])

  useEffect(() => {
    if (tab === 'playing') loadPlaying()
  }, [tab, loadPlaying])

  useEffect(() => {
    if (tab === 'playing') {
      setOpenPlayingOrbat(orbatId, () => loadPlaying(orbatId))
      setOpenStandardOrbat('', null)
    } else {
      setOpenPlayingOrbat('', null)
      setOpenStandardOrbat(sideId, () => loadStandard())
    }
    return () => {
      setOpenPlayingOrbat('', null)
      setOpenStandardOrbat('', null)
    }
  }, [tab, orbatId, sideId, loadPlaying, loadStandard])

  useEffect(() => {
    if (!visibleSideIds.length) return
    if (!visibleSideIds.includes(sideId)) setSideId(visibleSideIds[0])
  }, [visibleSideIds, sideId])

  useEffect(() => {
    if (!visibleOrbatIds.length) return
    if (!visibleOrbatIds.includes(orbatId)) setOrbatId(visibleOrbatIds[0])
  }, [visibleOrbatIds, orbatId])

  // A new server record replaces the local edit copy.
  const recordKey = `${tab}:${record?.id ?? ''}`
  const recordVersion = `${recordKey}:${record?.version ?? ''}`
  useEffect(() => {
    const switchedRecord = nodesRecordKey !== recordKey
    setNodesRecordKey(recordKey)
    // A partial save keeps the local tree only while the same ORBAT stays open.
    // Opening another side or tab must load that ORBAT's own nodes.
    if (!switchedRecord && partialVersions.current.has(recordVersion)) {
      partialVersions.current.delete(recordVersion)
      return
    }
    partialVersions.current.delete(recordVersion)
    const metadata = record?.metadata
    const air = tab === 'standard' ? airFromMetadata(metadata) : emptyAirBook()
    const land = tab === 'standard' ? landFromMetadata(metadata) : emptyLandBook()
    const naval = tab === 'standard' ? navalFromMetadata(metadata) : emptyNavalBook()
    const { arsenal } = tab === 'standard'
      ? promoteAirWeaponsToArsenal(metadata)
      : { arsenal: emptyArsenal() }
    const synced = nodeTypes.size ? prepareLandNodes(serverNodes) : serverNodes
    setNodes(synced)
    setAirBook(air)
    setLandBook(land)
    setNavalBook(naval)
    setArsenalBook(arsenal.weapons?.length ? arsenal : arsenalFromMetadata(metadata))
    setAirViewNodeId(null)
    setSelectedId((current) => (synced.some((node) => node.id === current) ? current : indexNodes(synced).roots[0]?.id ?? null))
    setSaveError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordVersion, nodeTypes])

  useEffect(() => {
    if (!nodeTypes.size || !record) return
    setNodes((current) => {
      const next = prepareLandNodes(current)
      return sameNodes(next, current) ? current : next
    })
  }, [prepareLandNodes, nodeTypes, record])
  // Every branch that has children starts expanded, in every displayed tree.
  useEffect(() => {
    const branches = []
    if (tab === 'standard') {
      const ids = visibleSideIds.length ? visibleSideIds : (sideId ? [sideId] : [])
      ids.forEach((id) => {
        const row = id === sideId ? record : standardCatalog[id]
        const list = id === sideId ? serverNodes : nodesOf(row?.orbatJson)
        const parents = new Set(list.map((node) => node.parentId).filter(Boolean).map(String))
        list.forEach((node) => {
          if (parents.has(String(node.id))) branches.push(node.id)
        })
      })
    } else {
      const ids = visibleOrbatIds.length ? visibleOrbatIds : (orbatId ? [orbatId] : [])
      ids.forEach((id) => {
        const row = orbats.find((item) => String(item.id) === String(id))
        const list = String(id) === String(orbatId) ? serverNodes : nodesOf(row?.orbatJson)
        const parents = new Set(list.map((node) => node.parentId).filter(Boolean).map(String))
        list.forEach((node) => {
          if (parents.has(String(node.id))) branches.push(node.id)
        })
      })
    }
    const unseen = branches.filter((id) => !knownRoots.current.has(String(id)))
    branches.forEach((id) => knownRoots.current.add(String(id)))
    if (!unseen.length) return
    setExpanded((current) => {
      const next = new Set(current)
      unseen.forEach((id) => next.add(id))
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordKey, visibleSideIds, visibleOrbatIds, standardCatalog, orbats])

  const isAirbase = useCallback((node) => {
    if (!node) return false
    const type = nodeTypes.get(node.nodeTypeId) || nodeTypes.get(Number(node.nodeTypeId))
    return type?.code === AIRBASE_CODE
  }, [nodeTypes])

  const openAirAllotment = (id) => {
    const node = index.byId.get(id)
    if (!isAirbase(node) || tab !== 'standard') return
    setSelectedId(id)
    setAirViewNodeId(id)
  }

  const applyLandSync = useCallback((list) => prepareLandNodes(list), [prepareLandNodes])

  const resetDraft = () => {
    const land = landFromMetadata(record?.metadata)
    const naval = navalFromMetadata(record?.metadata)
    const { arsenal } = promoteAirWeaponsToArsenal(record?.metadata)
    setLandBook(land)
    setNavalBook(naval)
    setArsenalBook(arsenal)
    setNodes(applyLandSync(serverNodes))
    setAirBook(tab === 'standard' ? airFromMetadata(record?.metadata) : emptyAirBook())
    setAirViewNodeId(null)
  }

  // ---- editing
  const openAdd = (id) => setDialog({ kind: 'add', id })
  const openRename = (id) => setDialog({ kind: 'rename', id })
  const openDelete = (id) => setDialog({ kind: 'delete', id })
  const openMark = (id) => {
    if (dirty) {
      push('Save the ORBAT first: the node must exist on the server.', 'warning')
      return
    }
    setDialog({ kind: 'mark', id })
  }
  const openUpdate = (id) => {
    if (dirty) {
      push('Save the ORBAT first: the node must exist on the server.', 'warning')
      return
    }
    setDialog({ kind: 'update', id })
  }

  const onTreeAction = (action, id) => {
    if (action === 'add') openAdd(id)
    if (action === 'rename') setDialog({ kind: 'edit', id })
    if (action === 'delete') openDelete(id)
  }

  const commitNode = async (values, parentId, sidePatch) => {
    if (dialog?.kind === 'edit') {
      if (sidePatch) {
        const side = sidesById.get(Number(sideId)) || sidesById.get(sideId)
        if (side) {
          await saveForce(side, {
            ...sidePatch,
            name: values.name,
          })
        }
      }
      setNodes((current) => applyLandSync(updateNode(current, dialog.id, values)))
    } else {
      const under = parentId || dialog.id
      const parentNode = index.byId.get(under)
      const type = nodeTypes.get(values.nodeTypeId) || nodeTypes.get(Number(values.nodeTypeId))
      const reason = placementReason(type, parentNode, nodes, values.homeSideId ?? homeSideNumeric, unitLevels, [...nodeTypes.values()])
      if (reason) {
        push(reason, 'warning')
        return
      }
      const result = addChild(nodes, under, values)
      setNodes(applyLandSync(result.nodes))
      setSelectedId(result.node.id)
      setExpanded((current) => new Set(current).add(under))
    }
    setDialog(null)
  }

  const placeToken = useOrbatPicture((state) => state.placeToken)
  const moveToken = useOrbatPicture((state) => state.moveToken)
  const selectToken = useOrbatPicture((state) => state.selectToken)
  const pictureSideId = tab === 'standard' ? Number(sideId) : record?.sideId
  const pictureSide = sidesById.get(pictureSideId) || sidesById.get(Number(pictureSideId)) || sidesById.get(String(pictureSideId))
  const pictureColour = pictureSide?.colour || SIDE_ICON_COLOR_FALLBACK
  const pictureTheme = useMemo(() => themeForSide(themes, pictureSide), [themes, pictureSide])
  const editingId = tab === 'playing' && record ? record.id : null

  const visibleStandardEntries = useMemo(
    () => (visibleSideIds.length ? visibleSideIds : (sideId ? [sideId] : []))
      .map((id) => ({
        key: `std:${id}`,
        sideId: id,
        side: sidesById.get(Number(id)) || sidesById.get(id) || sidesById.get(String(id)),
        record: id === sideId ? record : standardCatalog[id],
        focused: id === sideId,
      })),
    [visibleSideIds, sideId, sidesById, record, standardCatalog],
  )
  const visiblePlayingEntries = useMemo(
    () => (visibleOrbatIds.length ? visibleOrbatIds : (orbatId ? [orbatId] : []))
      .map((id) => {
        const row = orbats.find((item) => String(item.id) === String(id)) || (String(id) === String(orbatId) ? record : null)
        const side = row
          ? (sidesById.get(row.sideId) || sidesById.get(Number(row.sideId)) || sidesById.get(String(row.sideId)))
          : null
        return {
          key: `play:${id}`,
          orbatId: String(id),
          side,
          record: row,
          focused: String(id) === String(orbatId),
        }
      }),
    [visibleOrbatIds, orbatId, orbats, sidesById, record],
  )

  useEffect(() => {
    const pictured = []
    const entries = tab === 'standard' ? visibleStandardEntries : visiblePlayingEntries
    entries.forEach((entry) => {
      if (!entry.record) return
      const list = entry.focused ? nodes : nodesOf(entry.record.orbatJson)
      const air = entry.focused && tab === 'standard' ? airBook : airFromMetadata(entry.record.metadata)
      const colour = entry.side?.colour || SIDE_ICON_COLOR_FALLBACK
      pictured.push(...decoratePictureNodes(list, air, nodeTypes, colour, themeForSide(themes, entry.side), entry.key))
    })
    useOrbatPicture.getState().show(pictured, pictureColour, editable, pictureTheme, editingId)
  }, [tab, visibleStandardEntries, visiblePlayingEntries, nodes, airBook, pictureColour, nodeTypes, editable, pictureTheme, editingId, themes])

  useEffect(() => {
    useOrbatPicture.setState({ parentId: selectedId })
  }, [selectedId])

  useEffect(() => () => useOrbatPicture.getState().hide(), [])

  const lastPlaceToken = useRef(0)
  useEffect(() => {
    if (!placeToken || placeToken === lastPlaceToken.current) return
    lastPlaceToken.current = placeToken
    const place = useOrbatPicture.getState().place
    if (!place?.nodeTypeId) return
    if (!place.chooseParent && !place.parentId) return
    setDialog({
      kind: 'add',
      id: place.chooseParent ? null : place.parentId,
      chooseParent: Boolean(place.chooseParent),
      presetTypeId: place.nodeTypeId,
      preset: {
        latitude: roundCoordinate(place.latitude),
        longitude: roundCoordinate(place.longitude),
      },
    })
    useOrbatPicture.setState({ place: null })
  }, [placeToken])

  useEffect(() => {
    if (!moveToken) return
    const move = useOrbatPicture.getState().move
    if (!move) return
    setNodes((current) => applyLandSync(updateNode(current, move.id, {
      latitude: roundCoordinate(move.latitude),
      longitude: roundCoordinate(move.longitude),
    })))
  }, [moveToken, applyLandSync])

  useEffect(() => {
    if (!selectToken) return
    const picturedId = useOrbatPicture.getState().selectedId
    const ownerKey = useOrbatPicture.getState().nodes.find((node) => node.id === picturedId)?.ownerKey
    const focusOwner = () => {
      if (ownerKey?.startsWith('std:')) setSideId(ownerKey.slice(4))
      if (ownerKey?.startsWith('play:')) setOrbatId(ownerKey.slice(5))
      setSelectedId(picturedId)
    }
    const ownerDiffers = (ownerKey?.startsWith('std:') && ownerKey.slice(4) !== sideId)
      || (ownerKey?.startsWith('play:') && ownerKey.slice(5) !== String(orbatId))
    if (ownerDiffers) guard(focusOwner)
    else setSelectedId(picturedId)
  }, [selectToken])

  const homeSideNumeric = tab === 'standard' ? Number(sideId) : record?.sideId

  const addNode = async ({ name, nodeTypeId }) => {
    const parentNode = index.byId.get(dialog.id)
    const type = nodeTypes.get(nodeTypeId) || nodeTypes.get(Number(nodeTypeId))
    const reason = placementReason(type, parentNode, nodes, homeSideNumeric, unitLevels, [...nodeTypes.values()])
    if (reason) {
      push(reason, 'warning')
      return
    }
    const result = addChild(nodes, dialog.id, { name, nodeTypeId, homeSideId: homeSideNumeric })
    setNodes(applyLandSync(result.nodes))
    setSelectedId(result.node.id)
    setExpanded((current) => new Set(current).add(dialog.id))
    setDialog(null)
  }

  const renameNode = async ({ name }) => {
    setNodes((current) => applyLandSync(updateNode(current, dialog.id, { name })))
    setDialog(null)
  }

  const deleteNode = () => {
    const id = dialog.id
    const parentId = index.byId.get(id)?.parentId
    setNodes((current) => applyLandSync(removeSubtree(current, id)))
    setSelectedId(parentId || null)
    setDialog(null)
  }

  const placementTypes = useMemo(() => [...nodeTypes.values()], [nodeTypes])
  const dropAllowed = (id, parentId) => {
    if (!canReparent(nodes, id, parentId)) return false
    const node = index.byId.get(id)
    const parent = index.byId.get(parentId)
    if (!childAllowed(nodeTypes, node, parent, node?.homeSideId ?? homeSideNumeric, nodes, unitLevels)) return false
    return !subtreePlacementError(nodes, id, parentId, placementTypes, unitLevels, node?.homeSideId ?? homeSideNumeric)
  }

  const moveNode = (id, parentId) => {
    const node = index.byId.get(id)
    const parent = index.byId.get(parentId)
    if (!childAllowed(nodeTypes, node, parent, node?.homeSideId ?? homeSideNumeric, nodes, unitLevels)) {
      const type = nodeTypes.get(node?.nodeTypeId) || nodeTypes.get(Number(node?.nodeTypeId))
      push(placementReason(type, parent, nodes, node?.homeSideId ?? homeSideNumeric, unitLevels, placementTypes) || 'That type cannot sit under the chosen parent.', 'warning')
      return
    }
    const blocked = subtreePlacementError(nodes, id, parentId, placementTypes, unitLevels, node?.homeSideId ?? homeSideNumeric)
    if (blocked) {
      push(blocked, 'warning')
      return
    }
    setNodes((current) => applyLandSync(reparent(current, id, parentId)))
  }

  const latest = useRef({})
  latest.current = {
    tab, sideId, gameId, record, nodes, baselineNodes, airBook, serverAir, recordKey, nodeTypes, nodesRecordKey,
  }
  const saveQueue = useRef(Promise.resolve())
  const versionRef = useRef({})

  const updateStoredRecord = (target, updater) => {
    if (target.tab === 'standard') {
      setStandardCatalog((current) => {
        const row = current[target.sideId]
        if (!row) return current
        return { ...current, [target.sideId]: updater(row) }
      })
    } else {
      setOrbats((current) => current.map((item) => (String(item.id) === String(target.id) ? updater(item) : item)))
    }
  }

  /** Sends only the nodes that differ from the saved copy. Requests run one after another. */
  const saveChanges = (nodeList, { automatic = false } = {}) => {
    const snapshot = latest.current
    if (!snapshot.record) return Promise.resolve(null)
    const target = {
      tab: snapshot.tab,
      sideId: snapshot.sideId,
      gameId: snapshot.gameId,
      id: snapshot.record.id,
      key: snapshot.recordKey,
    }
    const sentNodes = nodeList || snapshot.nodes
    const sentAir = snapshot.airBook
    const run = async () => {
      const current = latest.current
      const sameRecord = current.recordKey === target.key
      // While another ORBAT is being opened, the local nodes can still belong to the previous one.
      if (!sameRecord || current.nodesRecordKey !== target.key) return null
      const baseNodes = current.baselineNodes
      const changes = diffNodes(baseNodes, sentNodes)
      const airChanged = target.tab === 'standard' && sameRecord && !sameValue(sentAir, current.serverAir)
      const knownVersion = versionRef.current[target.key]
      const version = knownVersion ?? current.record?.version ?? snapshot.record.version
      if (!changes.length && !airChanged) {
        if (automatic) setAutoSaveStatus('Saved')
        return current.record
      }
      if (automatic) setAutoSaveStatus('Saving')
      setSaveError('')
      const body = { version, changes }
      if (airChanged) {
        body.air = sentAir
        body.baseAir = current.serverAir
        body.airChanged = true
      }
      try {
        const result = target.tab === 'standard'
          ? await api.patchStandardOrbat(target.sideId, body)
          : await api.patchPlayingOrbat(target.gameId, target.id, body)
        versionRef.current[target.key] = result.version
        const changedNodes = result.changedNodes || []
        const removedIds = result.removedIds || []
        partialVersions.current.add(`${target.key}:${result.version}`)
        updateStoredRecord(target, (row) => {
          const merged = mergeNodeChanges(nodesOf(row.orbatJson), changedNodes, removedIds)
          const metadata = airChanged && result.metadata ? result.metadata : row.metadata
          return { ...row, version: result.version, orbatJson: { ...(row.orbatJson || {}), nodes: merged }, metadata }
        })
        if (latest.current.recordKey === target.key) {
          // Keep edits made while the request was running; adopt saved values for nodes left unchanged.
          const sentById = new Map(sentNodes.map((node) => [String(node.id), node]))
          const responseById = new Map(changedNodes.map((node) => [String(node.id), node]))
          setNodes((local) => {
            const removed = new Set(removedIds.map(String))
            const next = local
              .filter((node) => !removed.has(String(node.id)))
              .map((node) => {
                const id = String(node.id)
                const response = responseById.get(id)
                const sent = sentById.get(id)
                if (response && sent && sameValue(node, sent)) return response
                return node
              })
            return applyLandSync(next)
          })
          if (airChanged) setAirBook((local) => (sameValue(local, sentAir) && result.metadata ? airFromMetadata(result.metadata) : local))
        }
        if (target.tab === 'playing') refreshSituation()
        if (automatic) setAutoSaveStatus('Saved')
        return result
      } catch (error) {
        const conflict = error?.code === 'CONFLICT' || /conflict|changed by someone/i.test(error?.message || '')
        const message = conflict
          ? (error?.message || 'Another user changed this node. Reload and try again.')
          : (error?.message || 'The ORBAT could not be saved.')
        setSaveError(message)
        push(message, 'error')
        if (automatic) setAutoSaveStatus('Save failed')
        return null
      }
    }
    const queued = saveQueue.current.then(run, run)
    saveQueue.current = queued.catch(() => null)
    return queued
  }

  useEffect(() => {
    if (!autoSave || !(editable || airEditable) || !dirty || !record) return undefined
    if (nodesRecordKey !== recordKey) return undefined
    if (autoSaveStatus === 'Save failed') return undefined
    const timer = setTimeout(() => {
      saveChanges(undefined, { automatic: true })
    }, 500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSave, editable, dirty, nodes, airBook, record?.id, autoSaveStatus, nodesRecordKey, recordKey])

  const failedNodes = useRef(null)
  const failedAir = useRef(null)
  useEffect(() => {
    if (autoSaveStatus !== 'Save failed') {
      failedNodes.current = nodes
      failedAir.current = airBook
      return
    }
    if (failedNodes.current !== nodes || failedAir.current !== airBook) setAutoSaveStatus('')
  }, [nodes, airBook, autoSaveStatus])

  useEffect(() => subscribeOrbatChanges((change) => {
    const current = latest.current
    const matches = change.kind === 'standard'
      ? current.tab === 'standard' && String(change.sideId) === String(current.sideId)
      : current.tab === 'playing' && String(change.id) === String(current.record?.id)
    const visibleOther = change.kind === 'standard'
      ? current.tab === 'standard' && String(change.sideId) !== String(current.sideId)
      : current.tab === 'playing' && String(change.id) !== String(current.record?.id)

    const target = change.kind === 'standard'
      ? { tab: 'standard', sideId: String(change.sideId) }
      : { tab: 'playing', id: change.id }

    if (visibleOther) {
      updateStoredRecord(target, (row) => {
        if (change.version != null && row.version != null && change.version <= row.version) return row
        return {
          ...row,
          version: change.version ?? row.version,
          orbatJson: { ...(row.orbatJson || {}), nodes: mergeNodeChanges(nodesOf(row.orbatJson), change.changedNodes, change.removedIds) },
          metadata: change.airChanged ? metadataWithAir(row.metadata || {}, change.air) : row.metadata,
        }
      })
      return
    }
    if (!matches || !current.record) return
    if (change.version != null && current.record.version != null && change.version <= current.record.version) return

    const key = current.recordKey
    versionRef.current[key] = change.version
    partialVersions.current.add(`${key}:${change.version}`)
    const previousSaved = new Map(current.baselineNodes.map((node) => [String(node.id), node]))
    updateStoredRecord(target, (row) => ({
      ...row,
      version: change.version ?? row.version,
      orbatJson: { ...(row.orbatJson || {}), nodes: mergeNodeChanges(nodesOf(row.orbatJson), change.changedNodes, change.removedIds) },
      metadata: change.airChanged ? metadataWithAir(row.metadata || {}, change.air) : row.metadata,
    }))
    setNodes((local) => {
      const localById = new Map(local.map((node) => [String(node.id), node]))
      const removed = new Set((change.removedIds || []).map(String))
      // A node edited locally and not yet saved keeps the local edit.
      const accepted = (change.changedNodes || []).filter((node) => {
        const id = String(node.id)
        const localNode = localById.get(id)
        const savedNode = previousSaved.get(id)
        if (!localNode) return true
        if (!savedNode) return sameValue(localNode, node)
        return sameValue(localNode, savedNode) || sameValue(localNode, node)
      })
      const acceptedRemoved = [...removed].filter((id) => {
        const localNode = localById.get(id)
        const savedNode = previousSaved.get(id)
        return !localNode || !savedNode || sameValue(localNode, savedNode)
      })
      return applyLandSync(mergeNodeChanges(local, accepted, acceptedRemoved))
    })
    if (change.airChanged && current.tab === 'standard') {
      setAirBook((local) => (sameValue(local, current.serverAir) ? airFromMetadata({ std: { air: change.air } }) : local))
    }
  }), [])

  const save = async (metadata, nodeList) => {
    if (!record) return null
    setSaving(true)
    setSaveError('')
    const savingNodes = applyLandSync(nodeList || nodes)
    const illegal = savingNodes.find((node) => {
      const parent = node.parentId ? savingNodes.find((item) => String(item.id) === String(node.parentId)) : null
      const type = nodeTypes.get(node.nodeTypeId) || nodeTypes.get(Number(node.nodeTypeId))
      return Boolean(placementReason(type, parent, savingNodes, node.homeSideId ?? homeSideNumeric, unitLevels, placementTypes))
    })
    if (illegal) {
      const parent = illegal.parentId ? savingNodes.find((item) => String(item.id) === String(illegal.parentId)) : null
      const type = nodeTypes.get(illegal.nodeTypeId) || nodeTypes.get(Number(illegal.nodeTypeId))
      const reason = placementReason(type, parent, savingNodes, illegal.homeSideId ?? homeSideNumeric, unitLevels, placementTypes)
      const message = `${illegal.name}: ${reason}`
      setSaveError(message)
      push(message, 'error')
      setSaving(false)
      return null
    }
    try {
      let nextMetadata = metadata
      if (tab === 'standard') {
        try {
          validateAirBook(airBook)
          assertAllotmentsFitCapacity(airBook, savingNodes)
        } catch (error) {
          setSaveError(error.message)
          push(error.message, 'error')
          setSaving(false)
          return null
        }
        nextMetadata = metadataWithAir(record.metadata || {}, airBook)
      }
      if (metadata?.status !== 'finalized') {
        const saved = await saveChanges(savingNodes, { automatic: false })
        setSaving(false)
        if (saved) push('ORBAT saved.', 'success')
        return saved
      }
      const body = { orbatJson: { ...(record.orbatJson || {}), nodes: savingNodes }, metadata: nextMetadata, version: record.version }
      const saved = tab === 'standard'
        ? await api.saveStandardOrbat(sideId, body)
        : await api.savePlayingOrbat(gameId, record.id, body)
      if (tab === 'standard') setStandardCatalog((current) => ({ ...current, [sideId]: saved }))
      else {
        setOrbats((current) => current.map((item) => (item.id === saved.id ? saved : item)))
        refreshSituation()
      }
      push(metadata?.status === 'finalized' ? 'ORBAT finalized.' : 'ORBAT saved.', 'success')
      return saved
    } catch (error) {
      const conflict = error?.code === 'CONFLICT' || /version|conflict/i.test(error?.message || '')
      const message = conflict
        ? (error?.message || 'Another user saved this ORBAT. Reload and try again.')
        : (error?.message || 'The ORBAT could not be saved.')
      setSaveError(message)
      push(message, 'error')
      return null
    } finally {
      setSaving(false)
    }
  }

  const reload = () => (tab === 'standard' ? loadStandard() : loadPlaying(orbatId))

  const markUser = async ({ name, password, roleIds, themeId, iconPath }) => {
    const node = index.byId.get(dialog.id)
    const created = await api.markAsUser({
      standardOrbatId: record.id,
      standardNodeId: node.id,
      name,
      password,
      roleIds,
      themeId: themeId ?? null,
      iconPath: iconPath ?? null,
    })
    setMarkedNodes((current) => new Map(current).set(node.id, created))
    push(`User ${created.name} created.`, 'success')
    setDialog(null)
    if (hasFunctionality(functionalities, FunctionalityCodes.MANAGE_USERS)) {
      useDirectoryStore.getState().run(() => directoryApi.loadWorkbench(userId)).catch(() => {})
    }
  }

  const updateUser = async ({ name, password, roleIds, themeId, iconPath }) => {
    const node = index.byId.get(dialog.id)
    const body = {
      standardOrbatId: record.id,
      standardNodeId: node.id,
      name,
      roleIds,
      themeId: themeId ?? null,
      clearTheme: themeId == null,
      iconPath: iconPath || null,
      clearIcon: !iconPath,
    }
    if (password) body.password = password
    const saved = await api.updateMarkedUser(body)
    setMarkedNodes((current) => new Map(current).set(node.id, saved))
    push(`User ${saved.name} updated.`, 'success')
    setDialog(null)
  }

  const depthOf = useCallback((nodeId) => {
    let depth = 0
    let current = index.byId.get(nodeId)
    const seen = new Set()
    while (current?.parentId && !seen.has(current.id)) {
      seen.add(current.id)
      depth += 1
      current = index.byId.get(current.parentId)
    }
    return depth
  }, [index])

  const levelPeerIds = useCallback((nodeId) => {
    const targetDepth = depthOf(nodeId)
    return nodes
      .filter((item) => item.sourceNodeId && depthOf(item.id) === targetDepth)
      .map((item) => item.id)
  }, [nodes, depthOf])

  const toggleHold = (id) => {
    const node = index.byId.get(id)
    if (!node?.sourceNodeId || tab !== 'playing' || !editable) return
    setDialog({ kind: 'hold', id, held: !node.participationHeld })
  }

  const applyHold = async (scope) => {
    if (dialog?.kind !== 'hold') return
    const { id, held } = dialog
    const targetIds = scope === 'all' ? new Set(levelPeerIds(id)) : new Set([id])
    const next = nodes.map((item) => (targetIds.has(item.id) ? { ...item, participationHeld: held } : item))
    setNodes(next)
    setDialog(null)
    await save(record?.metadata, next)
  }

  const createForce = async (body) => {
    const created = await post('/sides', body)
    setDialog(null)
    setSides((current) => [...(current || []).filter((item) => item.id !== created.id), created])
    setSideId(String(created.id))
    setVisibleSideIds((current) => (current.includes(String(created.id)) ? current : [...current, String(created.id)]))
    const rows = await get('/themes')
    setThemes(rows.map(asTheme))
    try {
      const orbat = await api.getStandardOrbat(created.id)
      setStandard(orbat)
      setStandardCatalog((current) => ({ ...current, [created.id]: orbat }))
    } catch {
      setStandard(undefined)
    }
    push(`Side ${created.name} created.`, 'success')
  }

  const saveForce = async (side, patch) => {
    try {
      await put(`/sides/${side.id}`, {
        name: patch.name || side.name,
        description: side.description || '',
        colour: patch.colour,
        icon: patch.icon || null,
        themeId: Number(patch.themeId),
        country: side.country || null,
      })
      setSides(await api.listSides())
      const rows = await get('/themes')
      setThemes(rows.map(asTheme))
      push('Side saved.', 'success')
    } catch (error) {
      push(error?.message || 'The side could not be saved.', 'error')
      throw error
    }
  }

  const createStandard = async (id = sideId) => {
    if (!id) return
    setSaving(true)
    try {
      setSideId(id)
      const created = await api.createStandardOrbat(id)
      setStandardCatalog((current) => ({ ...current, [id]: created }))
    } catch (error) {
      push(error?.message || 'The standard ORBAT could not be created.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const replicate = async (id) => {
    const created = await api.replicatePlayingOrbat(gameId, id)
    setDialog(null)
    push(`Playing ORBAT for ${created.name} created.`, 'success')
    refreshSituation()
    await loadPlaying(created.id)
  }

  const createAlliance = async (body) => {
    const created = await api.createAlliance(gameId, body)
    setDialog(null)
    push(`Alliance ${created.side?.name || ''} created.`, 'success')
    refreshSituation()
    await loadPlaying(created.playingOrbatId)
  }

  const finalize = async () => {
    const saved = await save({ status: 'finalized' })
    if (saved) setDialog(null)
  }

  const reopen = async () => {
    if (!record) return
    setSaving(true)
    setSaveError('')
    try {
      const saved = await api.savePlayingOrbat(gameId, record.id, { metadata: { status: 'draft' }, version: record.version })
      setOrbats((current) => current.map((item) => (item.id === saved.id ? saved : item)))
      setDialog(null)
      refreshSituation()
      push('ORBAT is a draft again. Finalize it when the edits are done.', 'success')
    } catch (error) {
      const message = error?.message || 'The playing ORBAT could not be re-edited.'
      setSaveError(message)
      push(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const removeOrbat = async () => {
    try {
      await api.deletePlayingOrbat(gameId, record.id)
      push('Playing ORBAT deleted.', 'success')
      refreshSituation()
      setDialog(null)
      setOrbatId('')
      await loadPlaying('')
    } catch (error) {
      push(error?.message || 'The playing ORBAT could not be deleted.', 'error')
      setDialog(null)
    }
  }

  const branchIds = useMemo(() => {
    const entries = tab === 'standard' ? visibleStandardEntries : visiblePlayingEntries
    const ids = []
    entries.forEach((entry) => {
      const list = entry.focused ? nodes : nodesOf(entry.record?.orbatJson)
      const parents = new Set(list.map((node) => node.parentId).filter(Boolean).map(String))
      list.forEach((node) => {
        if (parents.has(String(node.id))) ids.push(node.id)
      })
    })
    return ids
  }, [tab, visibleStandardEntries, visiblePlayingEntries, nodes])
  const anyBranchCollapsed = branchIds.some((id) => !expanded.has(id))
  const toggleExpandAll = () => {
    setExpanded(anyBranchCollapsed ? new Set(branchIds) : new Set())
  }

  const menuNode = menu ? index.byId.get(menu.id) : null
  const closeMenu = () => setMenu(null)
  const markedHere = (id) => userByNode.has(id)
  const emptyHint = !loading && !loadError
    ? (tab === 'standard'
      ? (!sideRows.length
        ? 'No Sides Yet'
        : !visibleSideIds.length
          ? 'Select at least one side'
          : '')
      : (!gameId
        ? 'Choose A Game'
        : !orbats.length
          ? 'No playing ORBAT yet'
          : !visibleOrbatIds.length && orbats.length > 1
            ? 'Select at least one side'
            : ''))
    : ''

  if (!showStandard && !showPlaying) return <Caption>Your role does not include ORBAT.</Caption>
  if (!sides && !loadError) return <LoadingState label="Opening ORBAT" />

  const delNode = dialog?.kind === 'delete' ? index.byId.get(dialog.id) : null
  const delCount = delNode ? descendantIds(nodes, delNode.id).size : 0

  return (
    <Stack spacing={1}>
      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ alignItems: 'center', flexWrap: 'wrap', borderBottom: 1, borderColor: 'divider' }}
      >
        <PagedTabBar
          height={36}
          divider={false}
          tabs={[
            ...(showStandard ? [{ id: 'standard', label: 'Standard' }] : []),
            ...(showPlaying ? [{ id: 'playing', label: 'Playing' }] : []),
          ]}
          value={tab}
          onChange={(value) => guard(() => setTab(value))}
        />
        {record && canEdit ? (
          <FormControlLabel
            control={(
              <Switch
                size="small"
                checked={editMode}
                disabled={saving}
                onChange={(_, checked) => {
                  if (checked) setEditMode(true)
                  else guard(() => setEditMode(false))
                }}
              />
            )}
            label={editMode ? 'Edit mode' : 'Read only'}
            sx={{
              flexShrink: 0,
              mr: 0.5,
              mb: 0.5,
              ml: 0,
              gap: 0.25,
              '& .MuiFormControlLabel-label': { fontSize: 12, fontWeight: 650, lineHeight: 1.2 },
            }}
          />
        ) : null}
        {record && canEdit && editMode ? (
          <FormControlLabel
            control={(
              <Checkbox
                size="small"
                checked={autoSave}
                onChange={(_, checked) => setAutoSave(checked)}
                inputProps={{ 'aria-label': 'Auto Save' }}
              />
            )}
            label="Auto Save"
            sx={{
              flexShrink: 0,
              mr: 0.5,
              mb: 0.5,
              ml: 0,
              gap: 0.25,
              '& .MuiFormControlLabel-label': { fontSize: 12, fontWeight: 650, lineHeight: 1.2 },
            }}
          />
        ) : null}
        {autoSave && autoSaveStatus && editable ? (
          <Typography variant="caption" color={autoSaveStatus === 'Save failed' ? 'error' : 'text.secondary'} sx={{ mb: 0.5 }}>
            {autoSaveStatus}
          </Typography>
        ) : null}
        <Box sx={{ flex: 1 }} />
        <Box sx={{ mb: 0.5 }}>
          <IconAction
            label={anyBranchCollapsed ? 'Expand all' : 'Collapse all'}
            icon={anyBranchCollapsed ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
            onClick={toggleExpandAll}
            disabled={!branchIds.length}
          />
        </Box>
      </Stack>

      <>
      {tab === 'standard' ? (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {sideScoped || sideRows.length <= 1 ? null : (
            <>
              <SearchSelect
                size="small"
                label="Sides"
                multiple
                disableClearable
                fullWidth={false}
                options={sideRows}
                value={visibleSideIds}
                onChange={(ids) => guard(() => setVisibleSideIds(ids))}
                getOptionLabel={(side) => side.name}
                getOptionValue={(side) => String(side.id)}
                sx={fieldGrow}
              />
              <AllSidesToggle
                total={sideRows.length}
                selectedCount={visibleSideIds.length}
                disabled={!sideRows.length}
                onSelectAll={() => guard(() => setVisibleSideIds(sideRows.map((side) => String(side.id))))}
                onDeselectAll={() => guard(() => setVisibleSideIds([]))}
              />
            </>
          )}
          {canCreateForce ? (
            <IconAction label="Create Side" icon={<AddIcon fontSize="small" />} onClick={() => setDialog({ kind: 'force' })} />
          ) : null}
        </Stack>
      ) : (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchSelect
            size="small"
            label="Scenario"
            fullWidth={false}
            options={scenarios}
            value={scenarioId}
            onChange={(id) => guard(() => setScenarioId(id))}
            disabled={!scenarios.length}
            getOptionLabel={(item) => `${item.name}${item.active ? ' · Active' : ''}`}
            getOptionValue={(item) => item.id}
            sx={fieldGrow}
          />
          <SearchSelect
            size="small"
            label="Game"
            fullWidth={false}
            options={games}
            value={gameId}
            onChange={(id) => guard(() => setGameId(id))}
            disabled={!games.length}
            helperText={scenarioId && !games.length ? 'No games' : undefined}
            getOptionLabel={(item) => `${item.name}${item.active ? ' · Active' : ''}`}
            getOptionValue={(item) => item.id}
            sx={fieldGrow}
          />
          {sideScoped || orbats.length <= 1 ? null : (
            <>
              <SearchSelect
                size="small"
                label="Sides"
                multiple
                disableClearable
                fullWidth={false}
                options={orbats}
                value={visibleOrbatIds}
                onChange={(ids) => guard(() => setVisibleOrbatIds(ids))}
                disabled={!orbats.length}
                getOptionLabel={(item) => `${item.name}${item.metadata?.alliance ? ' (alliance)' : ''}`}
                getOptionValue={(item) => String(item.id)}
                sx={fieldGrow}
              />
              <AllSidesToggle
                total={orbats.length}
                selectedCount={visibleOrbatIds.length}
                disabled={!orbats.length}
                onSelectAll={() => guard(() => setVisibleOrbatIds(orbats.map((item) => String(item.id))))}
                onDeselectAll={() => guard(() => setVisibleOrbatIds([]))}
              />
            </>
          )}
          {canPlaying || canAlliance ? (
            <IconAction label="Create Side" icon={<AddIcon fontSize="small" />} onClick={() => setDialog({ kind: 'playing-side' })} disabled={!gameId} />
          ) : null}
        </Stack>
      )}

      {loadError ? (
        <Alert severity="error" action={<IconAction label="Retry" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={reload} />}>{loadError}</Alert>
      ) : null}
      {saveError ? (
        <Alert severity="error" action={<IconAction label="Reload" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={reload} />}>{saveError}</Alert>
      ) : null}

      {record && tab === 'standard' && visibleSideIds.includes(sideId) && (dirty || (airEditable && airDirty)) && !(autoSave && editable && autoSaveStatus !== 'Save failed') ? (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {dirty || airDirty ? <Chip size="small" label="Unsaved" color="warning" /> : null}
          <Box sx={{ flex: 1 }} />
          {autoSave && editable && autoSaveStatus === 'Save failed' ? (
            <IconAction label="Retry" icon={<RefreshOutlinedIcon fontSize="small" />} disabled={saving} onClick={() => { setAutoSaveStatus(''); saveChanges(undefined, { automatic: true }) }} />
          ) : null}
          {!autoSave && (editable || (airEditable && airDirty)) ? (
            <>
              <IconAction label="Discard" icon={<UndoIcon fontSize="small" />} disabled={!dirty || saving} onClick={resetDraft} />
              <IconAction label={saving ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={!dirty || saving} onClick={() => save(undefined)} />
            </>
          ) : null}
        </Stack>
      ) : null}
      {record && tab === 'playing' && (visibleOrbatIds.includes(String(orbatId)) || (orbats.length <= 1 && !visibleOrbatIds.length)) ? (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="subtitle2" sx={{ minWidth: 0 }} noWrap>{record.name}</Typography>
          <Chip size="small" label={`v${record.version}`} variant="outlined" />
          <Chip size="small" label={status} color={status === 'finalized' ? 'success' : 'default'} />
          {dirty && !(autoSave && editable && autoSaveStatus !== 'Save failed') ? <Chip size="small" label="Unsaved" color="warning" /> : null}
          <Box sx={{ flex: 1 }} />
          {autoSave && editable && dirty && autoSaveStatus === 'Save failed' ? (
            <IconAction label="Retry" icon={<RefreshOutlinedIcon fontSize="small" />} disabled={saving} onClick={() => { setAutoSaveStatus(''); saveChanges(undefined, { automatic: true }) }} />
          ) : null}
          {editable && !autoSave ? (
            <>
              <IconAction label="Discard" icon={<UndoIcon fontSize="small" />} disabled={!dirty || saving} onClick={resetDraft} />
              <IconAction label={saving ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={!dirty || saving} onClick={() => save(undefined)} />
            </>
          ) : null}
          {canRevise && status === 'finalized' ? (
            <IconAction label="Re-edit" icon={<EditOutlinedIcon fontSize="small" />} disabled={saving} onClick={() => setDialog({ kind: 'reopen' })} />
          ) : null}
          {canRevise && status !== 'finalized' ? (
            <IconAction label="Finalize" icon={<CheckIcon fontSize="small" />} color="success" disabled={saving} onClick={() => setDialog({ kind: 'finalize' })} />
          ) : null}
          {canRevise ? (
            <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={saving} onClick={() => setDialog({ kind: 'delete-orbat' })} />
          ) : null}
        </Stack>
      ) : null}

      {loading ? <LoadingState label="Loading ORBAT" /> : null}

      {emptyHint ? <Caption>{emptyHint}</Caption> : null}

      {!loading && (tab === 'standard' ? visibleStandardEntries.length : visiblePlayingEntries.length) ? (
        <Box sx={{ minWidth: 0, minHeight: 200, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1, p: airViewNodeId ? 1 : 0 }}>
          {tab === 'standard' && airViewNodeId && index.byId.get(airViewNodeId) ? (
            <AirAllotmentPanel
              node={index.byId.get(airViewNodeId)}
              air={airBook}
              editable={airEditable}
              onChange={setAirBook}
              onBack={() => setAirViewNodeId(null)}
            />
          ) : (
            <Stack spacing={0} divider={<Box sx={{ borderBottom: 1, borderColor: 'divider' }} />}>
              {(tab === 'standard' ? visibleStandardEntries : visiblePlayingEntries).map((entry) => {
                const treeRecord = entry.record
                const treeNodes = entry.focused ? nodes : nodesOf(treeRecord?.orbatJson)
                const treeTheme = themeForSide(themes, entry.side)
                const treeEditable = editable && entry.focused
                return (
                  <Box
                    key={entry.key}
                    sx={{
                      borderLeft: 3,
                      borderColor: entry.focused ? 'primary.main' : 'transparent',
                      bgcolor: entry.focused ? 'action.hover' : 'transparent',
                    }}
                  >
                    {treeRecord == null && tab === 'standard' ? (
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: 'center', px: 1.5, py: 1, cursor: entry.focused ? 'default' : 'pointer' }}
                        onClick={() => {
                          if (entry.focused) return
                          guard(() => setSideId(entry.sideId))
                        }}
                      >
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Caption>{treeRecord === null ? 'This side has no standard ORBAT yet.' : 'Loading ORBAT.'}</Caption>
                        </Box>
                        {canStandard ? (
                          <IconAction
                            label="Create Standard ORBAT"
                            icon={<AccountTreeIcon fontSize="small" />}
                            onClick={(event) => {
                              event.stopPropagation()
                              createStandard(entry.sideId)
                            }}
                            disabled={saving}
                          />
                        ) : null}
                      </Stack>
                    ) : treeNodes.length ? (
                      <OrbatTree
                        nodes={treeNodes}
                        nodeTypes={nodeTypes}
                        sidesById={sidesById}
                        selectedId={entry.focused ? selectedId : null}
                        onSelect={(id) => {
                          const select = () => {
                            if (tab === 'standard') setSideId(entry.sideId)
                            else setOrbatId(entry.orbatId)
                            setSelectedId(id)
                            setAirViewNodeId(null)
                          }
                          if (entry.focused) select()
                          else guard(select)
                        }}
                        expanded={expanded}
                        setExpanded={setExpanded}
                        editable={treeEditable}
                        onContextMenu={(point, id) => {
                          const open = () => {
                            if (tab === 'standard') setSideId(entry.sideId)
                            else setOrbatId(entry.orbatId)
                            setSelectedId(id)
                            setMenu({ ...point, id })
                          }
                          if (entry.focused) open()
                          else guard(open)
                        }}
                        onMove={treeEditable ? moveNode : () => {}}
                        dropAllowed={treeEditable ? dropAllowed : undefined}
                        onAction={onTreeAction}
                        userByNode={userByNode}
                        iconTheme={treeTheme}
                      />
                    ) : (
                      <Box sx={{ px: 1.5, pb: 1 }}><Caption>This ORBAT has no nodes.</Caption></Box>
                    )}
                  </Box>
                )
              })}
            </Stack>
          )}
        </Box>
      ) : null}

      {editable ? (
        <OrbatTypePalette
          types={[...nodeTypes.values()]}
          nodes={nodes}
          iconTheme={pictureTheme}
          homeSideId={tab === 'standard' ? homeSideNumeric : null}
          levels={unitLevels}
        />
      ) : null}
      <Menu
        open={Boolean(menu)}
        onClose={closeMenu}
        anchorReference="anchorPosition"
        anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined}
      >
        {tab === 'standard' && isAirbase(menuNode) && (canEditAir || canStandard) ? (
          <MenuItem onClick={() => { closeMenu(); openAirAllotment(menu.id) }}>Allot Air Resources…</MenuItem>
        ) : null}
        {editable ? <MenuItem onClick={() => { closeMenu(); openAdd(menu.id) }}>Add Child</MenuItem> : null}
        {editable ? <MenuItem onClick={() => { closeMenu(); setDialog({ kind: 'edit', id: menu.id }) }}>Edit</MenuItem> : null}
        {editable && menuNode?.parentId ? <MenuItem onClick={() => { closeMenu(); openDelete(menu.id) }}>Delete</MenuItem> : null}
        {tab === 'standard' && canMark && menu && !markedHere(menu.id) ? <MenuItem onClick={() => { closeMenu(); openMark(menu.id) }}>Mark as User</MenuItem> : null}
        {tab === 'standard' && canMark && menu && markedHere(menu.id) ? <MenuItem onClick={() => { closeMenu(); openUpdate(menu.id) }}>Update User</MenuItem> : null}
        {tab === 'playing' && editable && menuNode?.sourceNodeId ? (
          <MenuItem onClick={() => { closeMenu(); toggleHold(menu.id) }}>{menuNode.participationHeld ? 'Allow User' : 'Deactivate User'}</MenuItem>
        ) : null}
        {!editable && !(tab === 'standard' && canMark) ? <MenuItem disabled>Read Only</MenuItem> : null}
      </Menu>
      <NodeFormDialog
        open={dialog?.kind === 'add' || dialog?.kind === 'edit'}
        title={dialog?.kind === 'edit'
          ? (index.byId.get(dialog?.id)?.parentId == null && tab === 'standard' ? 'Edit Side' : 'Edit Node')
          : dialog?.chooseParent
            ? `Create ${[...nodeTypes.values()].find((type) => String(type.id) === String(dialog?.presetTypeId))?.name || 'Node'}`
            : 'Create Node'}
        types={[...nodeTypes.values()]}
        nodes={nodes}
        chooseParent={Boolean(dialog?.chooseParent)}
        suggestedParentId={selectedId}
        parent={dialog?.kind === 'add' && !dialog?.chooseParent ? index.byId.get(dialog?.id) : index.byId.get(index.byId.get(dialog?.id)?.parentId)}
        initial={dialog?.kind === 'edit' ? index.byId.get(dialog?.id) : null}
        preset={dialog?.preset}
        presetTypeId={dialog?.presetTypeId}
        iconTheme={pictureTheme}
        arsenalBook={arsenalBook}
        navalBook={navalBook}
        landUnitTypeOptions={landUnitTypeOptions}
        forceServices={forceServices}
        landBySide={landBySide}
        landWeaponsBySide={landWeaponsBySide}
        readOnly={!editable}
        levels={unitLevels}
        canAddEnum={hasFunctionality(functionalities, FunctionalityCodes.MANAGE_ENUMS)}
        sideId={sideId}
        homeSideId={
          dialog?.kind === 'edit'
            ? (index.byId.get(dialog?.id)?.homeSideId ?? homeSideNumeric)
            : (index.byId.get(dialog?.id)?.homeSideId
              ?? index.byId.get(index.byId.get(dialog?.id)?.parentId)?.homeSideId
              ?? homeSideNumeric)
        }
        side={dialog?.kind === 'edit' && index.byId.get(dialog?.id)?.parentId == null && tab === 'standard'
          ? (sidesById.get(Number(sideId)) || sidesById.get(sideId))
          : null}
        themes={themes}
        onLandUnitTypeAdded={(created) => setLandUnitTypeOptions((current) => (
          current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
        ))}
        onClose={() => setDialog(null)}
        onSubmit={commitNode}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title="Delete Node"
        message={delNode ? `Delete ${delNode.name}${delCount ? ` and its ${delCount} descendant${delCount === 1 ? '' : 's'}` : ''}? Nothing is kept until you save.` : ''}
        confirmLabel="Delete"
        onClose={() => setDialog(null)}
        onConfirm={deleteNode}
      />
      <MarkAsUserDialog
        open={dialog?.kind === 'mark' || dialog?.kind === 'update'}
        node={index.byId.get(dialog?.id)}
        user={dialog?.kind === 'update' ? userByNode.get(dialog.id) : null}
        roles={roles}
        themes={themes}
        sideId={sideId}
        sideName={sidesById.get(Number(sideId))?.name || ''}
        onClose={() => setDialog(null)}
        onSubmit={dialog?.kind === 'update' ? updateUser : markUser}
      />
      <OrbatMapChrome nodes={nodes} types={[...nodeTypes.values()]} />
      <ForceDialog open={dialog?.kind === 'force'} themes={themes} onClose={() => setDialog(null)} onSubmit={createForce} />
      <Dialog open={dialog?.kind === 'hold'} onClose={saving ? undefined : () => setDialog(null)} fullWidth maxWidth="xs">
        <DialogTitle>{dialog?.held ? 'Deactivate User' : 'Activate User'}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {dialog?.held
              ? `Deactivate only ${index.byId.get(dialog?.id)?.name || 'this user'}, or deactivate all ${dialog?.id ? levelPeerIds(dialog.id).length : 0} users at this level?`
              : `Activate only ${index.byId.get(dialog?.id)?.name || 'this user'}, or activate all ${dialog?.id ? levelPeerIds(dialog.id).length : 0} users at this level?`}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(null)} disabled={saving}>Cancel</Button>
          <Button variant="outlined" onClick={() => applyHold('one')} disabled={saving}>
            {dialog?.held ? 'Deactivate Selected' : 'Activate Selected'}
          </Button>
          <Button variant="contained" color={dialog?.held ? 'warning' : 'primary'} onClick={() => applyHold('all')} disabled={saving}>
            {dialog?.held ? 'Deactivate All at Level' : 'Activate All at Level'}
          </Button>
        </DialogActions>
      </Dialog>
      <PlayingSideDialog
        open={dialog?.kind === 'playing-side'}
        sides={freeCountries}
        themes={themes}
        allowSingle={canPlaying}
        allowAlliance={canAlliance}
        onClose={() => setDialog(null)}
        onSingle={replicate}
        onAlliance={createAlliance}
      />
      <ConfirmDialog
        open={dialog?.kind === 'finalize'}
        title="Finalize Playing ORBAT"
        message={`Save ${record?.name || 'this ORBAT'} and mark it finalized? If this game is active, its users can sign in. If the game is not active, they stay signed out.`}
        confirmLabel="Finalize"
        busy={saving}
        error={saveError}
        onClose={() => setDialog(null)}
        onConfirm={finalize}
      />
      <ConfirmDialog
        open={dialog?.kind === 'reopen'}
        title="Re-edit Playing ORBAT"
        message={`Return ${record?.name || 'this ORBAT'} to draft? The game stays as it is. If the game is active, users on this ORBAT are signed out until you finalize it again.`}
        confirmLabel="Re-edit"
        busy={saving}
        error={saveError}
        onClose={() => setDialog(null)}
        onConfirm={reopen}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete-orbat'}
        title="Delete Playing ORBAT"
        message={`Delete ${record?.name || 'this ORBAT'} from the game? Users assigned to it are unassigned.`}
        confirmLabel="Delete"
        onClose={() => setDialog(null)}
        onConfirm={removeOrbat}
      />
      <ConfirmDialog
        open={Boolean(discard)}
        title="Discard Changes"
        message="This ORBAT has unsaved changes. Discard them?"
        confirmLabel="Discard"
        onClose={() => setDiscard(null)}
        onConfirm={() => {
          const next = discard
          setDiscard(null)
          resetDraft()
          next?.run()
        }}
      />
      </>
    </Stack>
  )
}
