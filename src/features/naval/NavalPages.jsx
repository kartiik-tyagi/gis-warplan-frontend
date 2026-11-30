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
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { weaponsForService } from '../arsenal/arsenalModel'
import { listEnumChoices, loadNavalBook, saveNavalBook } from './navalApi'
import {
  assertUniqueNavalWeapons,
  emptyNavalBook,
  holdingQty,
  NAVAL_ARMED_KEYS,
  navalWeaponsPotential,
  removeById,
  setHolding,
  uid,
  upsertById,
} from './navalModel'

const TABS = [
  { id: 'aircraft', label: 'Naval aircraft' },
  { id: 'helicopters', label: 'Naval helicopters' },
  { id: 'surface', label: 'Surface classes' },
  { id: 'submarines', label: 'Submarine classes' },
  { id: 'systems', label: 'Sub-surface systems' },
  { id: 'mines', label: 'Naval mines' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'categories', label: 'Weapon categories' },
  { id: 'weapons', label: 'Weapons' },
]

const CATALOGUE = {
  aircraft: {
    key: 'aircraft',
    prefix: 'nac',
    route: 'aircraft',
    enumKey: 'naval-aircraft-role',
    enumField: 'role',
    enumLabel: 'Role',
    armed: true,
    fields: [
      { key: 'endurance_hours', label: 'Endurance hours' },
      { key: 'range_nm', label: 'Range (nm)' },
      { key: 'potential', label: 'Base potential' },
    ],
  },
  helicopters: {
    key: 'helicopters',
    prefix: 'nh',
    route: 'helicopters',
    enumKey: 'naval-helicopter-role',
    enumField: 'role',
    enumLabel: 'Role',
    armed: true,
    fields: [
      { key: 'endurance_hours', label: 'Endurance hours' },
      { key: 'range_nm', label: 'Range (nm)' },
      { key: 'potential', label: 'Base potential' },
    ],
  },
  surface: {
    key: 'surfaceClasses',
    prefix: 'sfc',
    route: 'surface',
    enumKey: 'surface-vessel-type',
    enumField: 'vesselType',
    enumLabel: 'Vessel type',
    armed: true,
    fields: [
      { key: 'speed_knots', label: 'Speed (kt)' },
      { key: 'displacement_t', label: 'Displacement (t)' },
      { key: 'potential', label: 'Base potential' },
    ],
  },
  submarines: {
    key: 'submarineClasses',
    prefix: 'ssc',
    route: 'submarines',
    enumKey: 'submarine-class-type',
    enumField: 'submarineType',
    enumLabel: 'Submarine type',
    armed: true,
    fields: [
      { key: 'speed_knots', label: 'Speed (kt)' },
      { key: 'potential', label: 'Base potential' },
    ],
  },
  systems: {
    key: 'subSurfaceSystems',
    prefix: 'sss',
    route: 'systems',
    enumKey: 'subsurface-system-type',
    enumField: 'systemType',
    enumLabel: 'System type',
    fields: [
      { key: 'detection_range_nm', label: 'Detection range (nm)' },
      { key: 'potential', label: 'Potential' },
    ],
  },
  mines: {
    key: 'mines',
    prefix: 'mine',
    route: 'mines',
    enumKey: 'naval-mine-type',
    enumField: 'mineType',
    enumLabel: 'Mine type',
    fields: [
      { key: 'potential', label: 'Potential' },
    ],
  },
}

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

function NavalHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_STANDARD_ORBAT)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'aircraft'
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

  const catalogue = CATALOGUE[tab]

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
        {!canEdit ? <Alert severity="info">You can view Naval Standard Data. Saving needs Manage Standard ORBAT.</Alert> : null}
        {!sideId ? (
          <Typography variant="body2" color="text.secondary">Choose a side.</Typography>
        ) : (
          <>
            <Tabs
              value={TABS.some((item) => item.id === tab) ? tab : 'aircraft'}
              onChange={(_, next) => setSearchParams({ tab: next, sideId })}
              variant="scrollable"
              allowScrollButtonsMobile
            >
              {TABS.map((item) => <Tab key={item.id} value={item.id} label={item.label} />)}
            </Tabs>
            <NavalSideBook
              sideId={sideId}
              tab={tab}
              canEdit={canEdit}
              onOpen={(kind, id) => navigate(`/standard/naval/${kind}/${id}?sideId=${sideId}`)}
            />
          </>
        )}
        {canEdit && sideId && catalogue ? (
          <CreateAction
            label="Add"
            onClick={() => navigate(`/standard/naval/${catalogue.route}/new?sideId=${sideId}`)}
          />
        ) : null}
        {canEdit && sideId && tab === 'categories' ? (
          <CreateAction label="Category" onClick={() => navigate(`/standard/naval/categories/new?sideId=${sideId}`)} />
        ) : null}
        {canEdit && sideId && tab === 'weapons' ? (
          <CreateAction label="Weapon" onClick={() => navigate(`/standard/naval/weapons/new?sideId=${sideId}`)} />
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

function NavalSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [naval, setNaval] = useState(emptyNavalBook())
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const loaded = await loadNavalBook(sideId)
      setOrbat(loaded.orbat)
      setNaval(loaded.naval)
    } catch (error) {
      setOrbat(null)
      setNaval(emptyNavalBook())
      push(error?.message || 'Naval data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  const persist = async (next) => {
    if (!canEdit) return
    setBusy(true)
    try {
      const saved = await saveNavalBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setNaval(saved.naval)
      push('Naval Standard Data saved.', 'success')
    } catch (error) {
      push(error?.message || 'Naval data could not be saved.', 'error')
      await reload()
    } finally {
      setBusy(false)
    }
  }

  if (orbat === undefined) return <LoadingState label="Loading naval data" />
  if (!orbat) {
    return <Alert severity="warning">This side has no standard ORBAT yet. Open ORBAT and create the side root first.</Alert>
  }

  if (tab === 'categories') {
    return (
      <ServiceArsenalList
        sideId={sideId}
        service="NAVAL"
        kind="categories"
        canEdit={canEdit}
        onOpen={(id) => onOpen('categories', id)}
      />
    )
  }

  if (tab === 'weapons') {
    return (
      <ServiceArsenalList
        sideId={sideId}
        service="NAVAL"
        kind="weapons"
        canEdit={canEdit}
        onOpen={(id) => onOpen('weapons', id)}
      />
    )
  }

  if (tab === 'holdings') {
    return <HoldingsTab naval={naval} disabled={!canEdit || busy} onSave={persist} />
  }

  const def = CATALOGUE[tab]
  if (!def) return null
  const rows = naval[def.key] || []

  return (
    <Stack spacing={1}>
      {!rows.length ? <Typography variant="body2" color="text.secondary">No entries yet.</Typography> : null}
      {rows.map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen(def.route, row.id)} /> : null}
        />
      ))}
    </Stack>
  )
}

function HoldingsTab({ naval, disabled, onSave }) {
  const [draft, setDraft] = useState(naval)
  useEffect(() => setDraft(naval), [naval])

  const sections = [
    { key: 'aircraft', label: 'Naval aircraft', catalogue: draft.aircraft },
    { key: 'helicopters', label: 'Naval helicopters', catalogue: draft.helicopters },
    { key: 'subSurfaceSystems', label: 'Sub-surface systems', catalogue: draft.subSurfaceSystems },
    { key: 'mines', label: 'Naval mines', catalogue: draft.mines },
  ]

  return (
    <Stack spacing={1.5}>
      {sections.map((section) => (
        <Stack key={section.key} spacing={1}>
          <Typography variant="overline">{section.label}</Typography>
          {!section.catalogue.length ? (
            <Typography variant="body2" color="text.secondary">No types yet.</Typography>
          ) : null}
          {section.catalogue.map((row) => {
            const qty = holdingQty(draft.holdings[section.key], row.id)
            return (
              <TextField
                key={row.id}
                size="small"
                type="number"
                label={row.name}
                value={qty}
                disabled={disabled}
                inputProps={{ min: 0, step: 1 }}
                onChange={(event) => {
                  const nextQty = Math.max(0, Number(event.target.value) || 0)
                  setDraft({
                    ...draft,
                    holdings: {
                      ...draft.holdings,
                      [section.key]: setHolding(draft.holdings[section.key], row.id, nextQty),
                    },
                  })
                }}
              />
            )
          })}
        </Stack>
      ))}
      <IconAction
        label="Save holdings"
        icon={<SaveOutlinedIcon fontSize="small" />}
        variant="contained"
        disabled={disabled}
        onClick={() => onSave(draft)}
      />
    </Stack>
  )
}

function CatalogueEditor({ kind }) {
  const def = CATALOGUE[kind]
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const armed = Boolean(def.armed) || NAVAL_ARMED_KEYS.includes(def.key)
  const [orbat, setOrbat] = useState(null)
  const [naval, setNaval] = useState(emptyNavalBook())
  const [choices, setChoices] = useState(EMPTY_LIST)
  const [navalWeapons, setNavalWeapons] = useState(EMPTY_LIST)
  const [arsenal, setArsenal] = useState({ weapons: [] })
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, enumChoices, arsenalLoaded] = await Promise.all([
          loadNavalBook(sideId),
          listEnumChoices(def.enumKey),
          armed ? loadArsenalBook(sideId) : Promise.resolve({ arsenal: { weapons: [] } }),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setNaval(loaded.naval)
        setChoices(enumChoices)
        setArsenal(arsenalLoaded.arsenal)
        setNavalWeapons(armed ? weaponsForService(arsenalLoaded.arsenal, 'NAVAL') : EMPTY_LIST)
        const existing = (loaded.naval[def.key] || []).find((row) => String(row.id) === String(id))
        const blank = { id: uid(def.prefix), name: '', short_name: '', potential: 0, weapons: [] }
        blank[def.enumField] = enumChoices[0]?.code || ''
        def.fields.forEach((field) => {
          if (blank[field.key] === undefined) blank[field.key] = field.key === 'potential' ? 0 : null
        })
        setDraft(existing ? { weapons: [], ...existing } : blank)
      } catch (error) {
        push(error?.message || 'Entry could not be loaded.', 'error')
        navigate(`/standard/naval?tab=${def.route}&sideId=${sideId}`)
      }
    })()
    return () => { live = false }
  }, [armed, def, id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const selectedWeaponIds = new Set((draft.weapons || []).map((row) => String(row.weaponId)).filter(Boolean))
  const unusedWeapons = navalWeapons.filter((w) => !selectedWeaponIds.has(String(w.id)))
  const livePotential = Math.max(0, parseNum(draft.potential) ?? 0)
    + (armed ? navalWeaponsPotential(draft.weapons, arsenal) : 0)

  const optionsForRow = (weaponId) => navalWeapons.filter(
    (w) => String(w.id) === String(weaponId) || !selectedWeaponIds.has(String(w.id)),
  )

  const setWeaponRow = (index, patch) => {
    const next = (draft.weapons || []).map((row, i) => (i === index ? { ...row, ...patch } : row))
    if (patch.weaponId) {
      const ids = next.map((row) => String(row.weaponId)).filter(Boolean)
      if (new Set(ids).size !== ids.length) {
        push('That weapon is already on this type. Raise Qty on the existing row.', 'warning')
        return
      }
    }
    set('weapons', next)
  }

  const addWeaponRow = () => {
    if (!unusedWeapons.length) {
      push('All NAVAL weapons are already on this type. Change Qty on an existing row.', 'warning')
      return
    }
    set('weapons', [...(draft.weapons || []), { weaponId: unusedWeapons[0].id, quantity: 1 }])
  }

  const save = async () => {
    if (!draft.name.trim()) {
      push('Name is required.', 'warning')
      return
    }
    if (!draft[def.enumField]) {
      push(`${def.enumLabel} is required.`, 'warning')
      return
    }
    const potential = parseNum(draft.potential)
    if (potential == null || potential < 0) {
      push('Potential must be zero or more.', 'warning')
      return
    }
    if (armed) {
      try {
        assertUniqueNavalWeapons((draft.weapons || []).filter((w) => w.weaponId))
      } catch (error) {
        push(error.message, 'warning')
        return
      }
    }
    setBusy(true)
    try {
      const row = {
        ...draft,
        name: draft.name.trim(),
        potential,
        weapons: armed
          ? (draft.weapons || []).filter((w) => w.weaponId).map((w) => ({
            weaponId: w.weaponId,
            quantity: parseNum(w.quantity) ?? 0,
          }))
          : [],
      }
      def.fields.forEach((field) => {
        if (field.key === 'potential') return
        row[field.key] = parseNum(draft[field.key])
      })
      const next = {
        ...naval,
        [def.key]: upsertById(naval[def.key], row),
      }
      await saveNavalBook(sideId, next, orbat)
      push(creating ? 'Created.' : 'Saved.', 'success')
      navigate(`/standard/naval?tab=${def.route}&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Could not save.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const holdingKey = def.key === 'surfaceClasses' || def.key === 'submarineClasses' ? null : def.key
      const next = {
        ...naval,
        [def.key]: removeById(naval[def.key], draft.id),
      }
      if (holdingKey && next.holdings[holdingKey]) {
        next.holdings = {
          ...next.holdings,
          [holdingKey]: (next.holdings[holdingKey] || []).filter((row) => String(row.typeId) !== String(draft.id)),
        }
      }
      await saveNavalBook(sideId, next, orbat)
      push('Removed.', 'success')
      navigate(`/standard/naval?tab=${def.route}&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Could not remove.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        {stickyBack(() => navigate(`/standard/naval?tab=${def.route}&sideId=${sideId}`), busy)}
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <TextField size="small" label="Short name" value={draft.short_name || ''} onChange={(e) => set('short_name', e.target.value)} />
        <SearchSelect
          required
          size="small"
          label={def.enumLabel}
          options={choices}
          value={draft[def.enumField] || ''}
          onChange={(code) => set(def.enumField, code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        {def.fields.map((field) => (
          <TextField
            key={field.key}
            size="small"
            type="number"
            required={field.key === 'potential'}
            label={field.label}
            value={numOrEmpty(draft[field.key])}
            onChange={(e) => set(field.key, e.target.value)}
            inputProps={field.key === 'potential' ? { min: 0 } : undefined}
          />
        ))}
        {armed ? (
          <>
            <TextField
              size="small"
              type="number"
              label="Potential"
              value={livePotential}
              InputProps={{ readOnly: true }}
            />
            <Typography variant="overline">Weapons</Typography>
            {!navalWeapons.length ? (
              <Alert severity="info">No NAVAL weapons yet. Add them under the Weapons tab.</Alert>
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
          </>
        ) : null}
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}

export function NavalHubPage() {
  return <NavalHub />
}

export function NavalAircraftEditorPage() {
  return <CatalogueEditor kind="aircraft" />
}

export function NavalHelicopterEditorPage() {
  return <CatalogueEditor kind="helicopters" />
}

export function NavalSurfaceEditorPage() {
  return <CatalogueEditor kind="surface" />
}

export function NavalSubmarineEditorPage() {
  return <CatalogueEditor kind="submarines" />
}

export function NavalSystemEditorPage() {
  return <CatalogueEditor kind="systems" />
}

export function NavalMineEditorPage() {
  return <CatalogueEditor kind="mines" />
}
