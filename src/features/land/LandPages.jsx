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
import { WeaponPackageEditor } from '../../shared/ui/WeaponPackageEditor'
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
  emptyLandBook,
  removeById,
  uid,
  upsertById,
} from './landModel'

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
  if (tab === 'resources') {
    createAction = <CreateAction label="Create Unit Resource" onClick={() => navigate(`/standard/land/resources/new?sideId=${sideId}`)} />
  } else if (tab === 'operations') {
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
  const [unitTypes, setUnitTypes] = useState(EMPTY_LIST)
  const [opTypes, setOpTypes] = useState(EMPTY_LIST)

  const reload = useCallback(async () => {
    try {
      const [loaded, types, ops] = await Promise.all([
        loadLandBook(sideId),
        listEnumChoices('land-unit-type', sideId).catch(() => EMPTY_LIST),
        listEnumChoices('land-operation-type', sideId).catch(() => EMPTY_LIST),
      ])
      setOrbat(loaded.orbat)
      setLand(loaded.land)
      setUnitTypes(types)
      setOpTypes(ops)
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
      {!land.unitResources.length ? <Typography variant="body2" color="text.secondary">No unit resource templates yet.</Typography> : null}
      {sortAlpha(land.unitResources, (row) => labelOfChoice(unitTypes, row.unitTypeId) || 'Unit type').map((row) => (
        <EntityCard
          key={row.id}
          title={labelOfChoice(unitTypes, row.unitTypeId) || 'Unit type'}
          meta={row.resourcePotential != null ? `OLI/WEI ${row.resourcePotential}` : undefined}
          onClick={() => onOpenResource(row.id)}
          actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpenResource(row.id)} /> : null}
        />
      ))}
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
  const creating = id === 'new'
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const [orbat, setOrbat] = useState(null)
  const [land, setLand] = useState(emptyLandBook())
  const [unitTypes, setUnitTypes] = useState(EMPTY_LIST)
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
          listEnumChoices('land-unit-type', sideId),
          loadArsenalBook(sideId),
          listEnumChoices('force-service').catch(() => EMPTY_LIST),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setLand(loaded.land)
        setUnitTypes(types)
        setArsenal(arsenalLoaded.arsenal)
        setLandWeapons(weaponsForService(arsenalLoaded.arsenal, forceServiceIdForBook(forceServices, 'LAND')))
        const existing = loaded.land.unitResources.find((row) => String(row.id) === String(id))
        setDraft(existing || {
          id: uid('res'),
          unitTypeId: types[0]?.id || '',
          detectionRange: null,
          engagementRange: null,
          speedDay: null,
          speedNight: null,
          frontage: null,
          depth: null,
          aVehicles: null,
          bVehicles: null,
          otherVehicles: null,
          resourcePotential: 0,
          weapons: [],
        })
      } catch (error) {
        push(error?.message || 'Unit resource could not be loaded.', 'error')
        navigate('/standard/land')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading unit resource" />

  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => clearFieldError(current, key))
  }

  const save = async () => {
    const nextErrors = {}
    if (!draft.unitTypeId) nextErrors.unitTypeId = requiredError('Land Unit Type')
    const nums = {
      detectionRange: 'Detection Range',
      engagementRange: 'Engagement Range',
      speedDay: 'Speed Day',
      speedNight: 'Speed Night',
      frontage: 'Frontage',
      depth: 'Depth',
      aVehicles: 'A Vehicles',
      bVehicles: 'B Vehicles',
      otherVehicles: 'Other Vehicles',
      resourcePotential: 'OLI/WEI',
    }
    Object.entries(nums).forEach(([key, label]) => {
      const value = draft[key]
      if (value !== '' && value != null && (Number(value) < 0 || !Number.isFinite(Number(value)))) {
        nextErrors[key] = formError(`${label} must be zero or more.`)
      }
    })
    const dup = land.unitResources.find((row) => String(row.unitTypeId) === String(draft.unitTypeId)
      && String(row.id) !== String(draft.id))
    if (dup) nextErrors.unitTypeId = formError('A resource template already exists for this land unit type.')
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
      const row = {
        ...draft,
        detectionRange: parseNum(draft.detectionRange),
        engagementRange: parseNum(draft.engagementRange),
        speedDay: parseNum(draft.speedDay),
        speedNight: parseNum(draft.speedNight),
        frontage: parseNum(draft.frontage),
        depth: parseNum(draft.depth),
        aVehicles: parseNum(draft.aVehicles),
        bVehicles: parseNum(draft.bVehicles),
        otherVehicles: parseNum(draft.otherVehicles),
        resourcePotential: parseNum(draft.resourcePotential) ?? 0,
        weapons: (draft.weapons || []).filter((w) => w.weaponId).map((w) => ({
          weaponId: w.weaponId,
          quantity: parseNum(w.quantity) ?? 0,
        })),
      }
      const next = { ...land, unitResources: upsertById(land.unitResources, row) }
      await saveLandBook(sideId, next, orbat)
      push(creating ? 'Unit resource created.' : 'Unit resource saved.', 'success')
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
      const next = { ...land, unitResources: removeById(land.unitResources, draft.id) }
      await saveLandBook(sideId, next, orbat)
      push('Unit resource removed.', 'success')
      navigate(`/standard/land?tab=resources&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Unit resource could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Unit Resource', creating)} onClick={() => navigate(`/standard/land?tab=resources&sideId=${sideId}`)} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <EnumChoiceField
          listKey="land-unit-type"
          required
          label="Land Unit Type"
          options={unitTypes}
          value={draft.unitTypeId || ''}
          error={Boolean(errors.unitTypeId)}
          helperText={errors.unitTypeId}
          onChange={(unitTypeId) => set('unitTypeId', unitTypeId)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setUnitTypes((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        <FormGrid>
          <FormTextField type="number" label="Detection Range" value={numOrEmpty(draft.detectionRange)} onChange={(e) => set('detectionRange', e.target.value)} fieldError={errors.detectionRange} />
          <FormTextField type="number" label="Engagement Range" value={numOrEmpty(draft.engagementRange)} onChange={(e) => set('engagementRange', e.target.value)} fieldError={errors.engagementRange} />
          <FormTextField type="number" label="Speed Day" value={numOrEmpty(draft.speedDay)} onChange={(e) => set('speedDay', e.target.value)} fieldError={errors.speedDay} />
          <FormTextField type="number" label="Speed Night" value={numOrEmpty(draft.speedNight)} onChange={(e) => set('speedNight', e.target.value)} fieldError={errors.speedNight} />
          <FormTextField type="number" label="Frontage" value={numOrEmpty(draft.frontage)} onChange={(e) => set('frontage', e.target.value)} fieldError={errors.frontage} />
          <FormTextField type="number" label="Depth" value={numOrEmpty(draft.depth)} onChange={(e) => set('depth', e.target.value)} fieldError={errors.depth} />
          <FormTextField type="number" label="A Vehicles" value={numOrEmpty(draft.aVehicles)} onChange={(e) => set('aVehicles', e.target.value)} fieldError={errors.aVehicles} />
          <FormTextField type="number" label="B Vehicles" value={numOrEmpty(draft.bVehicles)} onChange={(e) => set('bVehicles', e.target.value)} fieldError={errors.bVehicles} />
          <FormTextField type="number" label="Other Vehicles" value={numOrEmpty(draft.otherVehicles)} onChange={(e) => set('otherVehicles', e.target.value)} fieldError={errors.otherVehicles} />
          <FormTextField
            type="number"
            label="OLI/WEI"
            value={numOrEmpty(draft.resourcePotential)}
            onChange={(e) => set('resourcePotential', e.target.value)}
            fieldError={errors.resourcePotential}
            inputProps={{ min: 0 }}
          />
        </FormGrid>
        <WeaponPackageEditor
          weapons={draft.weapons || []}
          arsenalWeapons={landWeapons}
          arsenal={arsenal}
          basePotential={parseNum(draft.resourcePotential) ?? 0}
          potentialLabel="OLI/WEI"
          emptyHint="No LAND weapons yet."
          onChange={(next) => set('weapons', next)}
          onWarn={(message) => push(message, 'warning')}
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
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
