import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Checkbox,
  Chip,
  FormControlLabel,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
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
import { listAirWeaponTypes, listEnumChoices, loadAirBook, saveAirBook } from './airApi'
import {
  AIRCRAFT_CATEGORIES,
  AIRCRAFT_ROLES,
  AIRCRAFT_SUB_TYPES,
  allottedQty,
  emptyAirBook,
  remainingPool,
  removeById,
  setHolding,
  uid,
  upsertById,
} from './airModel'

const TABS = [
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'configs', label: 'Weapon config' },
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

function AirHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_STANDARD_ORBAT)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab') || 'aircraft'
  const tab = rawTab === 'compat' ? 'configs' : rawTab
  const sideId = searchParams.get('sideId') || ''

  useEffect(() => {
    if (rawTab === 'compat') {
      setSearchParams({ tab: 'configs', sideId }, { replace: true })
    }
  }, [rawTab, sideId, setSearchParams])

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
        {!canEdit ? <Alert severity="info">You can view Air Standard Data. Saving needs Manage Standard ORBAT.</Alert> : null}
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
            <AirSideBook sideId={sideId} tab={tab} canEdit={canEdit} onOpen={(kind, id) => navigate(`/standard/air/${kind}/${id}?sideId=${sideId}`)} />
          </>
        )}
        {canEdit && sideId && (tab === 'aircraft' || tab === 'weapons') ? (
          <CreateAction label={tab === 'aircraft' ? 'Aircraft' : 'Weapon'} onClick={() => navigate(`/standard/air/${tab === 'aircraft' ? 'aircraft' : 'weapons'}/new?sideId=${sideId}`)} />
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

function AirSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [air, setAir] = useState(emptyAirBook())
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const loaded = await loadAirBook(sideId)
      setOrbat(loaded.orbat)
      setAir(loaded.air)
    } catch (error) {
      setOrbat(null)
      setAir(emptyAirBook())
      push(error?.message || 'Air data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  const persist = async (next) => {
    if (!canEdit) return
    setBusy(true)
    try {
      const saved = await saveAirBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setAir(saved.air)
      push('Air Standard Data saved.', 'success')
    } catch (error) {
      push(error?.message || 'Air data could not be saved.', 'error')
      await reload()
    } finally {
      setBusy(false)
    }
  }

  if (orbat === undefined) return <LoadingState label="Loading air data" />
  if (!orbat) {
    return <Alert severity="warning">This side has no standard ORBAT yet. Open ORBAT and create the side root first.</Alert>
  }

  if (tab === 'aircraft') {
    return (
      <Stack spacing={1}>
        {!air.aircraft.length ? <Typography variant="body2" color="text.secondary">No aircraft types yet.</Typography> : null}
        {air.aircraft.map((row) => (
          <EntityCard
            key={row.id}
            title={row.name}
            subtitle={[row.short_name, row.category].filter(Boolean).join(' · ')}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen('aircraft', row.id)} /> : null}
          />
        ))}
      </Stack>
    )
  }

  if (tab === 'weapons') {
    return (
      <Stack spacing={1}>
        {!air.weapons.length ? <Typography variant="body2" color="text.secondary">No weapons yet.</Typography> : null}
        {air.weapons.map((row) => (
          <EntityCard
            key={row.id}
            title={row.name}
            subtitle={row.type || ''}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen('weapons', row.id)} /> : null}
          />
        ))}
      </Stack>
    )
  }

  if (tab === 'holdings') {
    return (
      <HoldingsTab
        air={air}
        disabled={!canEdit || busy}
        onSave={(next) => persist(next)}
      />
    )
  }

  return (
    <WeaponConfigTab
      air={air}
      disabled={!canEdit || busy}
      onSave={(next) => persist(next)}
    />
  )
}

function HoldingsTab({ air, disabled, onSave }) {
  const [draft, setDraft] = useState(air)
  useEffect(() => setDraft(air), [air])

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        How many of each type this side owns. Independent of airbase capacity. Allotments to bases cannot exceed these pools; a base with no capacity cannot receive aircraft.
      </Typography>
      <Typography variant="overline">Aircraft holdings</Typography>
      {draft.aircraft.map((row) => {
        const qty = draft.holdings.aircraft.find((item) => String(item.typeId) === String(row.id))?.quantity || 0
        const used = allottedQty(draft.aircraftAllotments, row.id)
        return (
          <TextField
            key={row.id}
            size="small"
            type="number"
            label={row.name}
            value={qty}
            helperText={`Already allotted to bases: ${used}. Remaining: ${Math.max(0, qty - used)}.`}
            disabled={disabled}
            inputProps={{ min: used, step: 1 }}
            onChange={(event) => {
              const nextQty = Math.max(used, Number(event.target.value) || 0)
              setDraft({
                ...draft,
                holdings: {
                  ...draft.holdings,
                  aircraft: setHolding(draft.holdings.aircraft, row.id, nextQty),
                },
              })
            }}
          />
        )
      })}
      <Typography variant="overline">Weapon holdings</Typography>
      {draft.weapons.map((row) => {
        const qty = draft.holdings.weapons.find((item) => String(item.typeId) === String(row.id))?.quantity || 0
        const used = allottedQty(draft.weaponAllotments, row.id)
        return (
          <TextField
            key={row.id}
            size="small"
            type="number"
            label={row.name}
            value={qty}
            helperText={`Already allotted to bases: ${used}. Remaining: ${Math.max(0, qty - used)}.`}
            disabled={disabled}
            inputProps={{ min: used, step: 1 }}
            onChange={(event) => {
              const nextQty = Math.max(used, Number(event.target.value) || 0)
              setDraft({
                ...draft,
                holdings: {
                  ...draft.holdings,
                  weapons: setHolding(draft.holdings.weapons, row.id, nextQty),
                },
              })
            }}
          />
        )
      })}
      {!draft.aircraft.length && !draft.weapons.length ? (
        <Typography variant="body2" color="text.secondary">
          Create types under the Aircraft and Weapons tabs first, then set how many the side owns here.
        </Typography>
      ) : null}
      <IconAction
        label="Save holdings"
        icon={<SaveOutlinedIcon fontSize="small" />}
        variant="contained"
        disabled={disabled}
        onClick={() => onSave(draft)}
      />
      {draft.aircraft.map((row) => {
        const left = remainingPool(draft.holdings.aircraft, draft.aircraftAllotments, row.id)
        return left < 0 ? <Alert key={`a-${row.id}`} severity="error">Negative pool for {row.name}</Alert> : null
      })}
    </Stack>
  )
}

/** One screen: pick an aircraft, then which weapons it carries and how many of each. */
function WeaponConfigTab({ air, disabled, onSave }) {
  const [draft, setDraft] = useState(air)
  const [aircraftId, setAircraftId] = useState(air.aircraft[0]?.id || '')
  const [addWeaponId, setAddWeaponId] = useState('')
  const [addQty, setAddQty] = useState('1')

  useEffect(() => {
    setDraft(air)
    if (!air.aircraft.some((row) => String(row.id) === String(aircraftId))) {
      setAircraftId(air.aircraft[0]?.id || '')
    }
  }, [air, aircraftId])

  const aircraft = draft.aircraft.find((row) => String(row.id) === String(aircraftId))
  const hardPoints = Number(aircraft?.hard_points)
  const loadout = useMemo(
    () => (draft.configs || []).filter((row) => String(row.aircraftId) === String(aircraftId)),
    [draft.configs, aircraftId],
  )
  const loadoutTotal = loadout.reduce((sum, row) => sum + Number(row.quantity || 0), 0)
  const fittedIds = new Set(loadout.map((row) => String(row.weaponId)))
  const availableWeapons = (draft.weapons || []).filter((weapon) => !fittedIds.has(String(weapon.id)))

  useEffect(() => {
    if (!availableWeapons.some((row) => String(row.id) === String(addWeaponId))) {
      setAddWeaponId(availableWeapons[0]?.id || '')
    }
  }, [availableWeapons, addWeaponId])

  const applyLoadout = (nextConfigs) => {
    const forThis = nextConfigs.filter((row) => String(row.aircraftId) === String(aircraftId))
    const otherCompat = (draft.compat || []).filter((row) => String(row.aircraftId) !== String(aircraftId))
    const thisCompat = forThis.map((cfg) => {
      const existing = (draft.compat || []).find(
        (row) => String(row.aircraftId) === String(cfg.aircraftId) && String(row.weaponId) === String(cfg.weaponId),
      )
      return existing || { id: uid('compat'), aircraftId: cfg.aircraftId, weaponId: cfg.weaponId }
    })
    setDraft({
      ...draft,
      configs: nextConfigs,
      compat: [...otherCompat, ...thisCompat],
    })
  }

  const setQty = (weaponId, quantity) => {
    const qty = Math.max(0, Number(quantity) || 0)
    let next = (draft.configs || []).filter(
      (row) => !(String(row.aircraftId) === String(aircraftId) && String(row.weaponId) === String(weaponId)),
    )
    if (qty >= 1) {
      const existing = (draft.configs || []).find(
        (row) => String(row.aircraftId) === String(aircraftId) && String(row.weaponId) === String(weaponId),
      )
      next = upsertById(next, {
        id: existing?.id || uid('cfg'),
        aircraftId,
        weaponId,
        quantity: qty,
      })
    }
    applyLoadout(next)
  }

  const addWeapon = () => {
    const qty = Number(addQty)
    if (!aircraftId || !addWeaponId || !Number.isInteger(qty) || qty < 1) return
    setQty(addWeaponId, qty)
    setAddQty('1')
  }

  const removeWeapon = (weaponId) => setQty(weaponId, 0)

  if (!draft.aircraft.length || !draft.weapons.length) {
    return (
      <Alert severity="info">
        Create at least one aircraft and one weapon first, then configure which weapons each aircraft carries.
      </Alert>
    )
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        Choose an aircraft, then add the weapons it may carry and how many of each on one airframe. That is both compatibility and loadout in one step.
      </Typography>
      <SearchSelect
        size="small"
        label="Aircraft"
        options={draft.aircraft}
        value={aircraftId}
        onChange={setAircraftId}
        getOptionLabel={(row) => row.name}
        getOptionValue={(row) => row.id}
        disabled={disabled}
      />
      {Number.isFinite(hardPoints) && hardPoints > 0 ? (
        <Chip
          size="small"
          color={loadoutTotal > hardPoints ? 'warning' : 'default'}
          label={`Hard points ${hardPoints} · fitted ${loadoutTotal}`}
          sx={{ alignSelf: 'flex-start' }}
        />
      ) : null}
      {loadoutTotal > hardPoints && Number.isFinite(hardPoints) ? (
        <Alert severity="warning">Fitted weapons ({loadoutTotal}) exceed hard points ({hardPoints}).</Alert>
      ) : null}

      {!loadout.length ? (
        <Typography variant="body2" color="text.secondary">No weapons on this aircraft yet. Add one below.</Typography>
      ) : (
        <Stack spacing={1}>
          {loadout.map((row) => {
            const weapon = draft.weapons.find((item) => String(item.id) === String(row.weaponId))
            return (
              <Stack key={row.id} direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                <TextField
                  size="small"
                  type="number"
                  label={weapon?.name || 'Weapon'}
                  value={row.quantity}
                  disabled={disabled}
                  inputProps={{ min: 1, step: 1 }}
                  sx={{ flex: 1 }}
                  onChange={(event) => setQty(row.weaponId, event.target.value)}
                />
                <IconAction
                  label="Remove"
                  icon={<DeleteOutlinedIcon fontSize="small" />}
                  disabled={disabled}
                  onClick={() => removeWeapon(row.weaponId)}
                />
              </Stack>
            )
          })}
        </Stack>
      )}

      <Typography variant="overline" color="text.secondary">Add weapon</Typography>
      <SearchSelect
        size="small"
        label="Weapon"
        options={availableWeapons}
        value={addWeaponId}
        onChange={setAddWeaponId}
        getOptionLabel={(row) => row.name}
        getOptionValue={(row) => row.id}
        disabled={disabled || !availableWeapons.length}
        helperText={!availableWeapons.length ? 'Every weapon is already on this aircraft.' : undefined}
      />
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <TextField
          size="small"
          type="number"
          label="Quantity"
          value={addQty}
          disabled={disabled || !addWeaponId}
          inputProps={{ min: 1, step: 1 }}
          sx={{ width: '8rem' }}
          onChange={(event) => setAddQty(event.target.value)}
        />
        <IconAction
          label="Add"
          icon={<SaveOutlinedIcon fontSize="small" />}
          disabled={disabled || !addWeaponId}
          onClick={addWeapon}
        />
      </Stack>

      <IconAction
        label="Save weapon config"
        icon={<SaveOutlinedIcon fontSize="small" />}
        variant="contained"
        disabled={disabled}
        onClick={() => onSave(draft)}
      />
    </Stack>
  )
}

function AircraftEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const [orbat, setOrbat] = useState(null)
  const [air, setAir] = useState(emptyAirBook())
  const [categories, setCategories] = useState(AIRCRAFT_CATEGORIES)
  const [subTypes, setSubTypes] = useState(AIRCRAFT_SUB_TYPES)
  const [roles, setRoles] = useState(AIRCRAFT_ROLES)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, cats, subs, roleRows] = await Promise.all([
          loadAirBook(sideId),
          listEnumChoices('aircraft-category', AIRCRAFT_CATEGORIES),
          listEnumChoices('aircraft-sub-type', AIRCRAFT_SUB_TYPES),
          listEnumChoices('aircraft-role', AIRCRAFT_ROLES),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setAir(loaded.air)
        setCategories(cats)
        setSubTypes(subs)
        setRoles(roleRows)
        const existing = loaded.air.aircraft.find((row) => String(row.id) === String(id))
        const base = existing || {
          id: uid('ac'),
          category: cats[0]?.code || 'FIGHTER',
          sub_type: '',
          name: '',
          short_name: '',
          min_flying_speed: null,
          max_flying_speed: null,
          endurance_hours: null,
          max_altitude: null,
          min_altitude: null,
          hard_points: null,
          fuel_capacity: null,
          radar_range: null,
          roles: [],
          roc_km: null,
          rod: null,
          has_high_flying_capacity: false,
        }
        setDraft({
          ...base,
          roles: Array.isArray(base.roles) ? base.roles : [],
          sub_type: base.sub_type || '',
        })
      } catch (error) {
        push(error?.message || 'Aircraft could not be loaded.', 'error')
        navigate('/standard/air')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading aircraft" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.name.trim()) {
      push('Name is required.', 'warning')
      return
    }
    setBusy(true)
    try {
      const next = {
        ...air,
        aircraft: upsertById(air.aircraft, {
          ...draft,
          name: draft.name.trim(),
          short_name: (draft.short_name || '').trim(),
          min_flying_speed: parseNum(draft.min_flying_speed),
          max_flying_speed: parseNum(draft.max_flying_speed),
          endurance_hours: parseNum(draft.endurance_hours),
          max_altitude: parseNum(draft.max_altitude),
          min_altitude: parseNum(draft.min_altitude),
          hard_points: parseNum(draft.hard_points),
          fuel_capacity: parseNum(draft.fuel_capacity),
          radar_range: parseNum(draft.radar_range),
          roc_km: parseNum(draft.roc_km),
          rod: parseNum(draft.rod),
          roles: Array.isArray(draft.roles) ? draft.roles : [],
        }),
      }
      await saveAirBook(sideId, next, orbat)
      push(creating ? 'Aircraft created.' : 'Aircraft saved.', 'success')
      navigate(`/standard/air?tab=aircraft&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Aircraft could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = {
        ...air,
        aircraft: removeById(air.aircraft, draft.id),
        holdings: { ...air.holdings, aircraft: (air.holdings.aircraft || []).filter((row) => String(row.typeId) !== String(draft.id)) },
        aircraftAllotments: (air.aircraftAllotments || []).filter((row) => String(row.typeId) !== String(draft.id)),
        compat: (air.compat || []).filter((row) => String(row.aircraftId) !== String(draft.id)),
        configs: (air.configs || []).filter((row) => String(row.aircraftId) !== String(draft.id)),
      }
      await saveAirBook(sideId, next, orbat)
      push('Aircraft removed.', 'success')
      navigate(`/standard/air?tab=aircraft&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Aircraft could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        {stickyBack(() => navigate(`/standard/air?tab=aircraft&sideId=${sideId}`), busy)}
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <TextField size="small" label="Short name" value={draft.short_name || ''} onChange={(e) => set('short_name', e.target.value)} />
        <SearchSelect
          required
          size="small"
          label="Category"
          options={categories}
          value={draft.category || ''}
          onChange={(code) => set('category', code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <SearchSelect
          size="small"
          label="Sub type"
          clearLabel="None"
          options={subTypes}
          value={draft.sub_type || ''}
          onChange={(code) => set('sub_type', code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <SearchSelect
          multiple
          size="small"
          label="Roles"
          options={roles}
          value={Array.isArray(draft.roles) ? draft.roles : []}
          onChange={(codes) => set('roles', Array.isArray(codes) ? codes : [])}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Min flying speed" value={numOrEmpty(draft.min_flying_speed)} onChange={(e) => set('min_flying_speed', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Max flying speed" value={numOrEmpty(draft.max_flying_speed)} onChange={(e) => set('max_flying_speed', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Endurance hours" value={numOrEmpty(draft.endurance_hours)} onChange={(e) => set('endurance_hours', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Hard points" value={numOrEmpty(draft.hard_points)} onChange={(e) => set('hard_points', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Min altitude" value={numOrEmpty(draft.min_altitude)} onChange={(e) => set('min_altitude', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Max altitude" value={numOrEmpty(draft.max_altitude)} onChange={(e) => set('max_altitude', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Fuel capacity" value={numOrEmpty(draft.fuel_capacity)} onChange={(e) => set('fuel_capacity', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="Radar range" value={numOrEmpty(draft.radar_range)} onChange={(e) => set('radar_range', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="ROC (km)" value={numOrEmpty(draft.roc_km)} onChange={(e) => set('roc_km', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="ROD" value={numOrEmpty(draft.rod)} onChange={(e) => set('rod', e.target.value)} fullWidth />
        </Stack>
        <FormControlLabel
          control={<Checkbox checked={Boolean(draft.has_high_flying_capacity)} onChange={(e) => set('has_high_flying_capacity', e.target.checked)} />}
          label="Has high flying capacity"
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}

function WeaponEditor() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const [orbat, setOrbat] = useState(null)
  const [air, setAir] = useState(emptyAirBook())
  const [types, setTypes] = useState(EMPTY_LIST)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, weaponTypes] = await Promise.all([loadAirBook(sideId), listAirWeaponTypes()])
        if (!live) return
        setOrbat(loaded.orbat)
        setAir(loaded.air)
        const choices = weaponTypes.map((row) => ({ code: row.code, label: row.label || row.code }))
        setTypes(choices)
        const existing = loaded.air.weapons.find((row) => String(row.id) === String(id))
        setDraft(existing || {
          id: uid('wpn'),
          name: '',
          type: choices[0]?.code || '',
          weight: null,
          sskp: null,
          cep: null,
          rep: null,
          dep: null,
        })
      } catch (error) {
        push(error?.message || 'Weapon could not be loaded.', 'error')
        navigate('/standard/air')
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading weapon" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.name.trim() || !draft.type) {
      push('Name and type are required.', 'warning')
      return
    }
    setBusy(true)
    try {
      const next = {
        ...air,
        weapons: upsertById(air.weapons, {
          ...draft,
          name: draft.name.trim(),
          weight: parseNum(draft.weight),
          sskp: parseNum(draft.sskp),
          cep: parseNum(draft.cep),
          rep: parseNum(draft.rep),
          dep: parseNum(draft.dep),
        }),
      }
      await saveAirBook(sideId, next, orbat)
      push(creating ? 'Weapon created.' : 'Weapon saved.', 'success')
      navigate(`/standard/air?tab=weapons&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Weapon could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = {
        ...air,
        weapons: removeById(air.weapons, draft.id),
        holdings: { ...air.holdings, weapons: (air.holdings.weapons || []).filter((row) => String(row.typeId) !== String(draft.id)) },
        weaponAllotments: (air.weaponAllotments || []).filter((row) => String(row.typeId) !== String(draft.id)),
        compat: (air.compat || []).filter((row) => String(row.weaponId) !== String(draft.id)),
        configs: (air.configs || []).filter((row) => String(row.weaponId) !== String(draft.id)),
      }
      await saveAirBook(sideId, next, orbat)
      push('Weapon removed.', 'success')
      navigate(`/standard/air?tab=weapons&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Weapon could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        {stickyBack(() => navigate(`/standard/air?tab=weapons&sideId=${sideId}`), busy)}
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <SearchSelect
          required
          size="small"
          label="Type"
          options={types}
          value={draft.type || ''}
          onChange={(code) => set('type', code)}
          getOptionLabel={(row) => row.label}
          getOptionValue={(row) => row.code}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="Weight" value={numOrEmpty(draft.weight)} onChange={(e) => set('weight', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="SSKP" value={numOrEmpty(draft.sskp)} onChange={(e) => set('sskp', e.target.value)} fullWidth />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField size="small" type="number" label="CEP" value={numOrEmpty(draft.cep)} onChange={(e) => set('cep', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="REP" value={numOrEmpty(draft.rep)} onChange={(e) => set('rep', e.target.value)} fullWidth />
          <TextField size="small" type="number" label="DEP" value={numOrEmpty(draft.dep)} onChange={(e) => set('dep', e.target.value)} fullWidth />
        </Stack>
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}

export function AirHubPage() {
  return <AirHub />
}

export function AirAircraftEditorPage() {
  return <AircraftEditor />
}

export function AirWeaponEditorPage() {
  return <WeaponEditor />
}
