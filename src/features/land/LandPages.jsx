import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Stack,
  TextField,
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
import { QtyMatrix } from '../../shared/ui/QtyMatrix'
import { StandardDataHub } from '../../shared/ui/StandardDataHub'
import { StickyBack } from '../../shared/ui/StickyBack'
import { WeaponPackageEditor } from '../../shared/ui/WeaponPackageEditor'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { listEnumChoices } from '../../shared/api/enumChoices'
import { get } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadLandBook, saveLandBook } from './landApi'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { weaponsForService } from '../arsenal/arsenalModel'
import {
  assertUniqueResourceWeapons,
  emptyLandBook,
  removeById,
  uid,
  upsertById,
} from './landModel'

const TABS = [
  { id: 'arm-bases', label: 'Arm bases' },
  { id: 'categories', label: 'Weapon categories' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'resources', label: 'Unit resources' },
  { id: 'operations', label: 'Operations' },
]

function LandHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_STANDARD_ORBAT)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'resources'
  const sideId = searchParams.get('sideId') || ''

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const rows = ((await get('/sides')) || EMPTY_LIST).filter((side) => side.kind === 'country')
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
    createAction = <CreateAction label="Unit resource" onClick={() => navigate(`/standard/land/resources/new?sideId=${sideId}`)} />
  } else if (tab === 'operations') {
    createAction = <CreateAction label="Operation" onClick={() => navigate(`/standard/land/operations/new?sideId=${sideId}`)} />
  } else if (tab === 'categories') {
    createAction = <CreateAction label="Category" onClick={() => navigate(`/standard/land/categories/new?sideId=${sideId}`)} />
  } else if (tab === 'weapons') {
    createAction = <CreateAction label="Weapon" onClick={() => navigate(`/standard/land/weapons/new?sideId=${sideId}`)} />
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
      viewOnlyMessage="You can view Land Standard Data. Saving needs Manage Standard ORBAT."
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
  const [arms, setArms] = useState(EMPTY_LIST)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [loaded, armChoices] = await Promise.all([
        loadLandBook(sideId),
        listEnumChoices('land-arm-type', sideId),
      ])
      setOrbat(loaded.orbat)
      setLand(loaded.land)
      setArms(armChoices)
    } catch (error) {
      setOrbat(null)
      setLand(emptyLandBook())
      push(error?.message || 'Land data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  const persist = async (next) => {
    if (!canEdit) return
    setBusy(true)
    try {
      const saved = await saveLandBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setLand(saved.land)
      push('Land Standard Data saved.', 'success')
    } catch (error) {
      push(error?.message || 'Land data could not be saved.', 'error')
      await reload()
    } finally {
      setBusy(false)
    }
  }

  if (orbat === undefined) return <LoadingState label="Loading land data" />
  if (!orbat) {
    return <Alert severity="warning">This side has no standard ORBAT yet. Open ORBAT and create the side root first.</Alert>
  }

  if (tab === 'arm-bases') {
    return (
      <ArmBasesTab
        land={land}
        arms={arms}
        disabled={!canEdit || busy}
        onSave={persist}
      />
    )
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
      {land.unitResources.map((row) => (
        <EntityCard
          key={row.id}
          title={row.unitType}
          meta={row.resourcePotential != null ? `P ${row.resourcePotential}` : undefined}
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
      {land.operations.map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={row.operationType || undefined}
          onClick={() => onOpenOperation(row.id)}
          actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpenOperation(row.id)} /> : null}
        />
      ))}
    </Stack>
  )
}

function ArmBasesTab({ land, arms, disabled, onSave }) {
  const push = useToastStore((state) => state.push)
  const [draft, setDraft] = useState(() => {
    const map = new Map((land.armBases || []).map((row) => [String(row.armType).toUpperCase(), row]))
    return (arms || []).map((arm) => ({
      armType: arm.code,
      basePotential: map.get(String(arm.code).toUpperCase())?.basePotential ?? 0,
      label: arm.label,
    }))
  })

  useEffect(() => {
    const map = new Map((land.armBases || []).map((row) => [String(row.armType).toUpperCase(), row]))
    setDraft((arms || []).map((arm) => ({
      armType: arm.code,
      basePotential: map.get(String(arm.code).toUpperCase())?.basePotential ?? 0,
      label: arm.label,
    })))
  }, [land, arms])

  return (
    <Stack spacing={1.25} sx={{ maxWidth: 560 }}>
      <QtyMatrix
        rows={draft.map((row) => ({
          id: row.armType,
          label: row.label || row.armType,
          value: row.basePotential,
        }))}
        disabled={disabled}
        emptyLabel="No arm types in enum yet."
        onChange={(id, value) => {
          setDraft((current) => current.map((item) => (
            String(item.armType) === String(id) ? { ...item, basePotential: value } : item
          )))
        }}
        onSave={disabled ? undefined : () => {
          for (const row of draft) {
            const value = Number(row.basePotential)
            if (row.basePotential !== '' && row.basePotential != null && (!Number.isFinite(value) || value < 0)) {
              push(`${row.label || row.armType} base potential must be zero or more.`, 'warning')
              return
            }
          }
          onSave({
            ...land,
            armBases: draft.map((row) => ({
              armType: row.armType,
              basePotential: parseNum(row.basePotential) ?? 0,
            })),
          })
        }}
        saveLabel="Save arm bases"
      />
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
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, types, arsenalLoaded] = await Promise.all([
          loadLandBook(sideId),
          listEnumChoices('land-unit-type', sideId),
          loadArsenalBook(sideId),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setLand(loaded.land)
        setUnitTypes(types)
        setArsenal(arsenalLoaded.arsenal)
        setLandWeapons(weaponsForService(arsenalLoaded.arsenal, 'LAND'))
        const existing = loaded.land.unitResources.find((row) => String(row.id) === String(id))
        setDraft(existing || {
          id: uid('res'),
          unitType: types[0]?.code || '',
          detectionRange: null,
          engagementRange: null,
          speedDay: null,
          speedNight: null,
          frontage: null,
          depth: null,
          aVehicles: null,
          bVehicles: null,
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

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.unitType) {
      push('Land unit type is required.', 'warning')
      return
    }
    const nums = ['detectionRange', 'engagementRange', 'speedDay', 'speedNight', 'frontage', 'depth', 'aVehicles', 'bVehicles', 'resourcePotential']
    for (const key of nums) {
      const value = draft[key]
      if (value !== '' && value != null && (Number(value) < 0 || !Number.isFinite(Number(value)))) {
        push(`${key} must be zero or more.`, 'warning')
        return
      }
    }
    const dup = land.unitResources.find((row) => String(row.unitType).toUpperCase() === String(draft.unitType).toUpperCase()
      && String(row.id) !== String(draft.id))
    if (dup) {
      push('A resource template already exists for this land unit type.', 'warning')
      return
    }
    try {
      assertUniqueResourceWeapons((draft.weapons || []).filter((w) => w.weaponId))
    } catch (error) {
      push(error.message, 'warning')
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
        <StickyBack onClick={() => navigate(`/standard/land?tab=resources&sideId=${sideId}`)} disabled={busy} />
        <EnumChoiceField
          listKey="land-unit-type"
          required
          label="Land unit type"
          options={unitTypes}
          value={draft.unitType || ''}
          onChange={(code) => set('unitType', code)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setUnitTypes((current) => (
            current.some((row) => row.code === created.code) ? current : [...current, created]
          ))}
        />
        <FormGrid>
          <TextField size="small" type="number" label="Detection range" value={numOrEmpty(draft.detectionRange)} onChange={(e) => set('detectionRange', e.target.value)} />
          <TextField size="small" type="number" label="Engagement range" value={numOrEmpty(draft.engagementRange)} onChange={(e) => set('engagementRange', e.target.value)} />
          <TextField size="small" type="number" label="Speed day" value={numOrEmpty(draft.speedDay)} onChange={(e) => set('speedDay', e.target.value)} />
          <TextField size="small" type="number" label="Speed night" value={numOrEmpty(draft.speedNight)} onChange={(e) => set('speedNight', e.target.value)} />
          <TextField size="small" type="number" label="Frontage" value={numOrEmpty(draft.frontage)} onChange={(e) => set('frontage', e.target.value)} />
          <TextField size="small" type="number" label="Depth" value={numOrEmpty(draft.depth)} onChange={(e) => set('depth', e.target.value)} />
          <TextField size="small" type="number" label="A vehicles" value={numOrEmpty(draft.aVehicles)} onChange={(e) => set('aVehicles', e.target.value)} />
          <TextField size="small" type="number" label="B vehicles" value={numOrEmpty(draft.bVehicles)} onChange={(e) => set('bVehicles', e.target.value)} />
          <TextField
            size="small"
            type="number"
            label="Resource potential"
            value={numOrEmpty(draft.resourcePotential)}
            onChange={(e) => set('resourcePotential', e.target.value)}
            inputProps={{ min: 0 }}
          />
        </FormGrid>
        <WeaponPackageEditor
          weapons={draft.weapons || []}
          arsenalWeapons={landWeapons}
          arsenal={arsenal}
          basePotential={parseNum(draft.resourcePotential) ?? 0}
          emptyHint="No LAND weapons in the arsenal yet. Add them under the Weapons tab."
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
          operationType: types[0]?.code || '',
          terrainTypes: [],
        })
      } catch (error) {
        push(error?.message || 'Operation could not be loaded.', 'error')
        navigate('/standard/land')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading operation" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.name.trim() || !draft.operationType) {
      push('Name and operation type are required.', 'warning')
      return
    }
    setBusy(true)
    try {
      const next = {
        ...land,
        operations: upsertById(land.operations, {
          ...draft,
          name: draft.name.trim(),
          terrainTypes: Array.isArray(draft.terrainTypes) ? draft.terrainTypes : [],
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
        <StickyBack onClick={() => navigate(`/standard/land?tab=operations&sideId=${sideId}`)} disabled={busy} />
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <EnumChoiceField
          listKey="land-operation-type"
          required
          label="Operation type"
          options={opTypes}
          value={draft.operationType || ''}
          onChange={(code) => set('operationType', code)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setOpTypes((current) => (
            current.some((row) => row.code === created.code) ? current : [...current, created]
          ))}
        />
        <EnumChoiceField
          listKey="terrain-type"
          multiple
          label="Terrain types"
          options={terrains}
          value={Array.isArray(draft.terrainTypes) ? draft.terrainTypes : []}
          onChange={(codes) => set('terrainTypes', Array.isArray(codes) ? codes : [])}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setTerrains((current) => (
            current.some((row) => row.code === created.code) ? current : [...current, created]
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
