import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Stack,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { EditorColumn, FormGrid } from '../../shared/ui/FormGrid'
import { IconAction } from '../../shared/ui/IconAction'
import { StandardDataHub } from '../../shared/ui/StandardDataHub'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FormTextField } from '../../shared/ui/FormTextField'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { clearFieldError, FORM_FIX_MESSAGE, formError, hasFormErrors, requiredError } from '../../shared/lib/formErrors'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { get } from '../../shared/api/http'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadLandBook, saveLandBook } from './landApi'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { forceServiceIdForBook, weaponsForService } from '../arsenal/arsenalModel'
import {
  assertUniqueResourceWeapons,
  copyNodeResources,
  defaultNodeResources,
  emptyLandBook,
  normalizeNodeResources,
  ownForcePotential,
  removeById,
  resourceForNodeType,
  upsertById,
} from './landModel'
import { LandResourceFields } from './LandResourceFields'
import { landUnitResourcesChecked } from '../admin/nodeTypeForm'

/** Label of the enum choice with this id, or '' when it is not in the list. */
function labelOfChoice(choices, id) {
  if (id == null || id === '') return ''
  return (choices || []).find((choice) => String(choice.id) === String(id))?.label || ''
}

const TABS = [
  { id: 'categories', label: 'Weapon categories' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'resources', label: 'Unit resources' },
  { id: 'operations', label: 'Operations' },
]

function LandHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_LAND)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'resources'
  const sideId = searchParams.get('sideId') || ''

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const rows = ((await get('/sides')) || EMPTY_LIST).filter((side) => side.kind === 'side')
        if (!live) return
        setSides(rows)
        if (!sideId && rows[0]) {
          setSearchParams({ tab, sideId: String(rows[0].id) }, { replace: true })
        }
      } catch (error) {
        if (!live) return
        setSides(EMPTY_LIST)
        push(error?.message || 'Sides could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [push, setSearchParams, sideId, tab])

  if (!sides) return <LoadingState label="Loading sides" />

  let createAction = null
  if (tab === 'operations') {
    createAction = <CreateAction label="Create Operation" onClick={() => navigate(`/standard/land/operations/new?sideId=${sideId}`)} />
  } else if (tab === 'categories') {
    createAction = <CreateAction label="Create Category" onClick={() => navigate(`/standard/land/categories/new?sideId=${sideId}`)} />
  } else if (tab === 'weapons') {
    createAction = <CreateAction label="Create Weapon" onClick={() => navigate(`/standard/land/weapons/new?sideId=${sideId}`)} />
  }

  return (
    <StandardDataHub
      sides={sides}
      sideId={sideId}
      onSideChange={(id) => setSearchParams({ tab, sideId: id })}
      tabs={TABS}
      tab={tab}
      onTabChange={(next) => setSearchParams({ tab: next, sideId })}
      canEdit={canEdit}
      createAction={createAction}
    >
      <LandSideBook
        sideId={sideId}
        tab={tab}
        canEdit={canEdit}
        onOpenResource={(id) => navigate(`/standard/land/resources/${id}?sideId=${sideId}`)}
        onOpenOperation={(id) => navigate(`/standard/land/operations/${id}?sideId=${sideId}`)}
        onOpenCategory={(id) => navigate(`/standard/land/categories/${id}?sideId=${sideId}`)}
        onOpenWeapon={(id) => navigate(`/standard/land/weapons/${id}?sideId=${sideId}`)}
      />
    </StandardDataHub>
  )
}

function LandSideBook({ sideId, tab, canEdit, onOpenResource, onOpenOperation, onOpenCategory, onOpenWeapon }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [land, setLand] = useState(emptyLandBook())
  const [nodeTypes, setNodeTypes] = useState(EMPTY_LIST)
  const [forceServices, setForceServices] = useState(EMPTY_LIST)
  const [arsenal, setArsenal] = useState({ weapons: [] })
  const [opTypes, setOpTypes] = useState(EMPTY_LIST)

  const reload = useCallback(async () => {
    try {
      const [loaded, types, ops, services, arsenalLoaded] = await Promise.all([
        loadLandBook(sideId),
        get('/node-types').catch(() => EMPTY_LIST),
        listEnumChoices('land-operation-type', sideId).catch(() => EMPTY_LIST),
        listEnumChoices('force-service').catch(() => EMPTY_LIST),
        loadArsenalBook(sideId).catch(() => ({ arsenal: { weapons: [] } })),
      ])
      setOrbat(loaded.orbat)
      setLand(loaded.land)
      setNodeTypes(Array.isArray(types) ? types : EMPTY_LIST)
      setOpTypes(ops)
      setForceServices(services)
      setArsenal(arsenalLoaded.arsenal || { weapons: [] })
    } catch (error) {
      setOrbat(null)
      setLand(emptyLandBook())
      push(error?.message || 'Land data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  if (orbat === undefined) return <LoadingState label="Loading land data" />
  if (!orbat) {
    return <Alert severity="warning">No standard ORBAT yet.</Alert>
  }

  if (tab === 'categories') {
    return (
      <ServiceArsenalList
        sideId={sideId}
        service="LAND"
        kind="categories"
        canEdit={canEdit}
        onOpen={onOpenCategory}
      />
    )
  }

  if (tab === 'weapons') {
    return (
      <ServiceArsenalList
        sideId={sideId}
        service="LAND"
        kind="weapons"
        canEdit={canEdit}
        onOpen={onOpenWeapon}
      />
    )
  }

  if (tab === 'resources') {
    return (
    <Stack spacing={0.75}>
      {!nodeTypes.some((type) => landUnitResourcesChecked(type, forceServices)) ? (
        <Typography variant="body2" color="text.secondary">No land node types have land unit resources.</Typography>
      ) : null}
      {sortAlpha(nodeTypes.filter((type) => landUnitResourcesChecked(type, forceServices)), (type) => type.name).map((type) => {
        const resources = resourceForNodeType(land, type.id)
        return (
          <EntityCard
            key={type.id}
            title={type.name}
            meta={`Force Potential ${ownForcePotential(resources, arsenal)}`}
            onClick={() => onOpenResource(type.id)}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpenResource(type.id)} /> : null}
          />
        )
      })}
    </Stack>
    )
  }

  return (
    <Stack spacing={0.75}>
      {!land.operations.length ? <Typography variant="body2" color="text.secondary">No land operations yet.</Typography> : null}
      {sortAlpha(land.operations, (row) => row.name).map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={labelOfChoice(opTypes, row.operationTypeId) || undefined}
          onClick={() => onOpenOperation(row.id)}
          actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpenOperation(row.id)} /> : null}
        />
      ))}
    </Stack>
  )
}

function ResourceEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_LAND)
  const [orbat, setOrbat] = useState(null)
  const [land, setLand] = useState(emptyLandBook())
  const [nodeTypes, setNodeTypes] = useState(EMPTY_LIST)
  const [selectedTypeId, setSelectedTypeId] = useState('')
  const [landWeapons, setLandWeapons] = useState(EMPTY_LIST)
  const [arsenal, setArsenal] = useState({ weapons: [] })
  const [draft, setDraft] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, types, arsenalLoaded, forceServices] = await Promise.all([
          loadLandBook(sideId),
          get('/node-types'),
          loadArsenalBook(sideId),
          listEnumChoices('force-service').catch(() => EMPTY_LIST),
        ])
        if (!live) return
        const available = sortAlpha(
          (Array.isArray(types) ? types : []).filter((type) => landUnitResourcesChecked(type, forceServices)),
          (type) => type.name,
        )
        const chosen = id && id !== 'new' && available.some((type) => String(type.id) === String(id))
          ? available.find((type) => String(type.id) === String(id))
          : available[0]
        setOrbat(loaded.orbat)
        setLand(loaded.land)
        setNodeTypes(available)
        setArsenal(arsenalLoaded.arsenal)
        setLandWeapons(weaponsForService(arsenalLoaded.arsenal, forceServiceIdForBook(forceServices, 'LAND')))
        setSelectedTypeId(chosen ? String(chosen.id) : '')
        setDraft(copyNodeResources(resourceForNodeType(loaded.land, chosen?.id || '')))
      } catch (error) {
        push(error?.message || 'Unit resource could not be loaded.', 'error')
        navigate('/standard/land')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading unit resource" />

  const chooseType = (nodeTypeId) => {
    setSelectedTypeId(String(nodeTypeId))
    setDraft(copyNodeResources(resourceForNodeType(land, nodeTypeId)))
    setErrors({})
  }

  const save = async () => {
    const nextErrors = {}
    if (!selectedTypeId) nextErrors.nodeTypeId = requiredError('Land Node Type')
    const nums = {
      detectionRangeM: 'Detection Range',
      engagementRangeM: 'Engagement Range',
      speedDayMps: 'Speed Day',
      speedNightMps: 'Speed Night',
      frontageM: 'Frontage',
      depthM: 'Depth',
      aVehicles: 'A Vehicles',
      bVehicles: 'B Vehicles',
      otherVehicles: 'Other Vehicles',
      forcePotentialExtra: 'Additional Force Potential',
    }
    Object.entries(nums).forEach(([key, label]) => {
      const value = draft[key]
      if (value !== '' && value != null && (Number(value) < 0 || !Number.isFinite(Number(value)))) {
        nextErrors[key] = formError(`${label} must be zero or more.`)
      }
    })
    try {
      assertUniqueResourceWeapons((draft.weapons || []).filter((w) => w.weaponId))
    } catch (error) {
      nextErrors.weapons = formError(error.message)
    }
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      push(FORM_FIX_MESSAGE, 'error')
      return
    }
    setBusy(true)
    try {
      const existing = land.nodeTypeResources.find((row) => String(row.nodeTypeId) === String(selectedTypeId))
      const row = {
        ...normalizeNodeResources(draft),
        id: existing?.id || `ntr-${selectedTypeId}`,
        nodeTypeId: Number(selectedTypeId),
        weapons: (draft.weapons || []).filter((w) => w.weaponId).map((w) => ({
          weaponId: w.weaponId,
          quantity: parseNum(w.quantity) ?? 1,
        })),
      }
      delete row.resourcePotential
      const next = {
        ...land,
        nodeTypeResources: [
          ...land.nodeTypeResources.filter((item) => String(item.nodeTypeId) !== String(selectedTypeId)),
          row,
        ],
      }
      const saved = await saveLandBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setLand(saved.land)
      push('Unit resource saved.', 'success')
      navigate(`/standard/land?tab=resources&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Unit resource could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = {
        ...land,
        nodeTypeResources: land.nodeTypeResources.filter((item) => String(item.nodeTypeId) !== String(selectedTypeId)),
      }
      const saved = await saveLandBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setLand(saved.land)
      setDraft(copyNodeResources(defaultNodeResources(selectedTypeId)))
      push('Unit resource reset to default values.', 'success')
    } catch (error) {
      push(error?.message || 'Unit resource could not be reset.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Unit Resource', false)} onClick={() => navigate(`/standard/land?tab=resources&sideId=${sideId}`)} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <SearchSelect
          required
          size="small"
          label="Land Node Type"
          options={nodeTypes}
          value={selectedTypeId}
          error={Boolean(errors.nodeTypeId)}
          disabled={!canEdit}
          onChange={chooseType}
          getOptionLabel={(type) => type.name}
          getOptionValue={(type) => String(type.id)}
          noOptionsText="No land node types have land unit resources."
        />
        {selectedTypeId ? (
          <LandResourceFields
            value={draft}
            onChange={(next) => {
              setDraft(next)
              setErrors({})
            }}
            landWeapons={landWeapons}
            arsenal={arsenal}
            disabled={!canEdit}
            errors={errors}
          />
        ) : (
          <Typography variant="body2" color="text.secondary">No land node types have land unit resources.</Typography>
        )}
        {canEdit && selectedTypeId ? (
          <Stack direction="row" spacing={1}>
            <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
            <IconAction label="Reset To Defaults" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} />
          </Stack>
        ) : null}
      </EditorColumn>
    </ExerciseLayout>
  )
}

function OperationEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const [orbat, setOrbat] = useState(null)
  const [land, setLand] = useState(emptyLandBook())
  const [opTypes, setOpTypes] = useState(EMPTY_LIST)
  const [terrains, setTerrains] = useState(EMPTY_LIST)
  const [draft, setDraft] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, types, terrainChoices] = await Promise.all([
          loadLandBook(sideId),
          listEnumChoices('land-operation-type', sideId),
          listEnumChoices('terrain-type', sideId),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setLand(loaded.land)
        setOpTypes(types)
        setTerrains(terrainChoices)
        const existing = loaded.land.operations.find((row) => String(row.id) === String(id))
        setDraft(existing || {
          id: uid('op'),
          name: '',
          operationTypeId: types[0]?.id || '',
          terrainTypeIds: [],
        })
      } catch (error) {
        push(error?.message || 'Operation could not be loaded.', 'error')
        navigate('/standard/land')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading operation" />

  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => clearFieldError(current, key))
  }

  const save = async () => {
    const nextErrors = {}
    if (!draft.name.trim()) nextErrors.name = requiredError('Name')
    if (!draft.operationTypeId) nextErrors.operationTypeId = requiredError('Operation Type')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      push(FORM_FIX_MESSAGE, 'error')
      return
    }
    setBusy(true)
    try {
      const next = {
        ...land,
        operations: upsertById(land.operations, {
          ...draft,
          name: draft.name.trim(),
          terrainTypeIds: Array.isArray(draft.terrainTypeIds) ? draft.terrainTypeIds : [],
        }),
      }
      await saveLandBook(sideId, next, orbat)
      push(creating ? 'Operation created.' : 'Operation saved.', 'success')
      navigate(`/standard/land?tab=operations&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Operation could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = { ...land, operations: removeById(land.operations, draft.id) }
      await saveLandBook(sideId, next, orbat)
      push('Operation removed.', 'success')
      navigate(`/standard/land?tab=operations&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Operation could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Operation', creating)} onClick={() => navigate(`/standard/land?tab=operations&sideId=${sideId}`)} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <FormTextField required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} fieldError={errors.name} />
        <EnumChoiceField
          listKey="land-operation-type"
          required
          label="Operation Type"
          options={opTypes}
          value={draft.operationTypeId || ''}
          error={Boolean(errors.operationTypeId)}
          helperText={errors.operationTypeId}
          onChange={(operationTypeId) => set('operationTypeId', operationTypeId)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setOpTypes((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        <EnumChoiceField
          listKey="terrain-type"
          multiple
          label="Terrain Types"
          options={terrains}
          value={Array.isArray(draft.terrainTypeIds) ? draft.terrainTypeIds : []}
          onChange={(ids) => set('terrainTypeIds', Array.isArray(ids) ? ids : [])}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setTerrains((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

export function LandHubPage() {
  return <LandHub />
}

export function LandResourceEditorPage() {
  return <ResourceEditor />
}

export function LandOperationEditorPage() {
  return <OperationEditor />
}
