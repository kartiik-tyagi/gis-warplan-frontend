import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  IconButton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { get } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { listEnumChoices, loadLandBook, saveLandBook } from './landApi'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { weaponsForService } from '../arsenal/arsenalModel'
import {
  assertUniqueResourceWeapons,
  emptyLandBook,
  removeById,
  resourceWeaponsPotential,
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

function stickyBack(onClick, disabled) {
  return (
    <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
      <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={onClick} disabled={disabled} />
    </Box>
  )
}

function numOrEmpty(value) {
  if (value === '' || value == null) return ''
  return String(value)
}

function parseNum(value) {
  if (value === '' || value == null) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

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

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        <SearchSelect
          size="small"
          label="Side"
          options={sides}
          value={sideId}
          onChange={(id) => setSearchParams({ tab, sideId: id })}
          getOptionLabel={(side) => side.name}
          getOptionValue={(side) => String(side.id)}
        />
        {!canEdit ? <Alert severity="info">You can view Land Standard Data. Saving needs Manage Standard ORBAT.</Alert> : null}
        {!sideId ? (
          <Typography variant="body2" color="text.secondary">Choose a side.</Typography>
        ) : (
          <>
            <Tabs
              value={tab}
              onChange={(_, next) => setSearchParams({ tab: next, sideId })}
              variant="scrollable"
              allowScrollButtonsMobile
            >
              {TABS.map((item) => <Tab key={item.id} value={item.id} label={item.label} />)}
            </Tabs>
            <LandSideBook
              sideId={sideId}
              tab={tab}
              canEdit={canEdit}
              onOpenResource={(id) => navigate(`/standard/land/resources/${id}?sideId=${sideId}`)}
              onOpenOperation={(id) => navigate(`/standard/land/operations/${id}?sideId=${sideId}`)}
              onOpenCategory={(id) => navigate(`/standard/land/categories/${id}?sideId=${sideId}`)}
              onOpenWeapon={(id) => navigate(`/standard/land/weapons/${id}?sideId=${sideId}`)}
            />
          </>
        )}
        {canEdit && sideId && tab === 'resources' ? (
          <CreateAction label="Unit resource" onClick={() => navigate(`/standard/land/resources/new?sideId=${sideId}`)} />
        ) : null}
        {canEdit && sideId && tab === 'operations' ? (
          <CreateAction label="Operation" onClick={() => navigate(`/standard/land/operations/new?sideId=${sideId}`)} />
        ) : null}
        {canEdit && sideId && tab === 'categories' ? (
          <CreateAction label="Category" onClick={() => navigate(`/standard/land/categories/new?sideId=${sideId}`)} />
        ) : null}
        {canEdit && sideId && tab === 'weapons' ? (
          <CreateAction label="Weapon" onClick={() => navigate(`/standard/land/weapons/new?sideId=${sideId}`)} />
        ) : null}
      </Stack>
    </ExerciseLayout>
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
        listEnumChoices('land-arm-type'),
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
      <Stack spacing={1}>
        {!land.unitResources.length ? <Typography variant="body2" color="text.secondary">No unit resource templates yet.</Typography> : null}
        {land.unitResources.map((row) => (
          <EntityCard
            key={row.id}
            title={row.unitType}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpenResource(row.id)} /> : null}
          />
        ))}
      </Stack>
    )
  }

  return (
    <Stack spacing={1}>
      {!land.operations.length ? <Typography variant="body2" color="text.secondary">No land operations yet.</Typography> : null}
      {land.operations.map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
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
    <Stack spacing={1.25}>
      <Typography variant="body2" color="text.secondary">
        Base force potential contributed by each arm type. Added to weapons and resource package on each land unit.
      </Typography>
      {draft.map((row, index) => (
        <TextField
          key={row.armType}
          size="small"
          type="number"
          label={row.label || row.armType}
          value={numOrEmpty(row.basePotential)}
          disabled={disabled}
          inputProps={{ min: 0 }}
          onChange={(e) => {
            const value = e.target.value
            setDraft((current) => current.map((item, i) => (i === index ? { ...item, basePotential: value } : item)))
          }}
        />
      ))}
      {!disabled ? (
        <IconAction
          label="Save arm bases"
          icon={<SaveOutlinedIcon fontSize="small" />}
          variant="contained"
          onClick={() => {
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
        />
      ) : null}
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
          listEnumChoices('land-unit-type'),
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
  const selectedWeaponIds = new Set((draft.weapons || []).map((row) => String(row.weaponId)).filter(Boolean))
  const unusedWeapons = landWeapons.filter((w) => !selectedWeaponIds.has(String(w.id)))
  const livePotential = Math.max(0, parseNum(draft.resourcePotential) ?? 0)
    + resourceWeaponsPotential(draft.weapons, arsenal)

  const optionsForRow = (weaponId) => landWeapons.filter(
    (w) => String(w.id) === String(weaponId) || !selectedWeaponIds.has(String(w.id)),
  )

  const setWeaponRow = (index, patch) => {
    const next = (draft.weapons || []).map((row, i) => (i === index ? { ...row, ...patch } : row))
    if (patch.weaponId) {
      const ids = next.map((row) => String(row.weaponId)).filter(Boolean)
      if (new Set(ids).size !== ids.length) {
        push('That weapon is already on this template. Raise Qty on the existing row.', 'warning')
        return
      }
    }
    set('weapons', next)
  }

  const addWeaponRow = () => {
    if (!unusedWeapons.length) {
      push('All LAND weapons are already on this template. Change Qty on an existing row.', 'warning')
      return
    }
    set('weapons', [...(draft.weapons || []), { weaponId: unusedWeapons[0].id, quantity: 1 }])
  }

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
      <Stack spacing={1.25}>
        {stickyBack(() => navigate(`/standard/land?tab=resources&sideId=${sideId}`), busy)}
        <SearchSelect
          required
          size="small"
          label="Land unit type"
          options={unitTypes}
          value={draft.unitType || ''}
          onChange={(code) => set('unitType', code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Detection range" value={numOrEmpty(draft.detectionRange)} onChange={(e) => set('detectionRange', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Engagement range" value={numOrEmpty(draft.engagementRange)} onChange={(e) => set('engagementRange', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Speed day" value={numOrEmpty(draft.speedDay)} onChange={(e) => set('speedDay', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Speed night" value={numOrEmpty(draft.speedNight)} onChange={(e) => set('speedNight', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Frontage" value={numOrEmpty(draft.frontage)} onChange={(e) => set('frontage', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Depth" value={numOrEmpty(draft.depth)} onChange={(e) => set('depth', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="A vehicles" value={numOrEmpty(draft.aVehicles)} onChange={(e) => set('aVehicles', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="B vehicles" value={numOrEmpty(draft.bVehicles)} onChange={(e) => set('bVehicles', e.target.value)} fullWidth />
        </Stack>
        <TextField
          size="small"
          type="number"
          label="Resource potential"
          value={numOrEmpty(draft.resourcePotential)}
          onChange={(e) => set('resourcePotential', e.target.value)}
          inputProps={{ min: 0 }}
        />
        <Typography variant="overline">Weapons</Typography>
        {!landWeapons.length ? (
          <Alert severity="info">No LAND weapons in the arsenal yet. Add them under Standard Data → Weapons (Land).</Alert>
        ) : null}
        {(draft.weapons || []).map((row, index) => (
          <Stack key={`${row.weaponId || 'empty'}-${index}`} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="center">
            <Box sx={{ flex: 1, width: '100%' }}>
              <SearchSelect
                size="small"
                label="Weapon"
                options={optionsForRow(row.weaponId)}
                value={row.weaponId || ''}
                onChange={(wid) => setWeaponRow(index, { weaponId: wid })}
                getOptionLabel={(w) => w.name}
                getOptionValue={(w) => w.id}
              />
            </Box>
            <TextField
              size="small"
              type="number"
              label="Qty"
              value={numOrEmpty(row.quantity)}
              inputProps={{ min: 1, step: 1 }}
              onChange={(e) => setWeaponRow(index, { quantity: e.target.value })}
            />
            <IconButton
              aria-label="Remove weapon"
              onClick={() => set('weapons', draft.weapons.filter((_, i) => i !== index))}
            >
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
        <IconAction
          label="Add weapon"
          icon={<AddIcon fontSize="small" />}
          disabled={!unusedWeapons.length}
          onClick={addWeaponRow}
        />
        <TextField
          size="small"
          type="number"
          label="Potential"
          value={String(livePotential)}
          InputProps={{ readOnly: true }}
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </Stack>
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
          listEnumChoices('land-operation-type'),
          listEnumChoices('terrain-type'),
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
      <Stack spacing={1.25}>
        {stickyBack(() => navigate(`/standard/land?tab=operations&sideId=${sideId}`), busy)}
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <SearchSelect
          required
          size="small"
          label="Operation type"
          options={opTypes}
          value={draft.operationType || ''}
          onChange={(code) => set('operationType', code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <SearchSelect
          multiple
          size="small"
          label="Terrain types"
          options={terrains}
          value={Array.isArray(draft.terrainTypes) ? draft.terrainTypes : []}
          onChange={(codes) => set('terrainTypes', Array.isArray(codes) ? codes : [])}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </Stack>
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
