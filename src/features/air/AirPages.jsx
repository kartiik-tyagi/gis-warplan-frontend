import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Checkbox,
  Chip,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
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
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FormTextField } from '../../shared/ui/FormTextField'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { clearFieldError, FORM_FIX_MESSAGE, hasFormErrors, requiredError } from '../../shared/lib/formErrors'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { get } from '../../shared/api/http'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadAirBook, saveAirBook } from './airApi'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { airWeaponsFromBooks, forceServiceIdForBook } from '../arsenal/arsenalModel'
import {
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
  { id: 'categories', label: 'Weapon categories' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'configs', label: 'Weapon config' },
]

function AirHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_AIR)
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

  const createAction = (tab === 'aircraft' || tab === 'weapons' || tab === 'categories')
    ? (
      <CreateAction
        label={tab === 'aircraft' ? 'Create Aircraft' : tab === 'categories' ? 'Create Category' : 'Create Weapon'}
        onClick={() => navigate(`/standard/air/${tab === 'aircraft' ? 'aircraft' : tab}/new?sideId=${sideId}`)}
      />
    )
    : null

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
      <AirSideBook
        sideId={sideId}
        tab={tab}
        canEdit={canEdit}
        onOpen={(kind, id) => navigate(`/standard/air/${kind}/${id}?sideId=${sideId}`)}
      />
    </StandardDataHub>
  )
}

function AirSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [air, setAir] = useState(emptyAirBook())
  const [busy, setBusy] = useState(false)
  const [aircraftCategories, setAircraftCategories] = useState(EMPTY_LIST)

  const reload = useCallback(async () => {
    try {
      const [loaded, arsenalLoaded, weaponCategories, aircraftCats, forceServices] = await Promise.all([
        loadAirBook(sideId),
        loadArsenalBook(sideId),
        listEnumChoices('air-weapon-category', sideId).catch(() => EMPTY_LIST),
        listEnumChoices('aircraft-category', sideId).catch(() => EMPTY_LIST),
        listEnumChoices('force-service').catch(() => EMPTY_LIST),
      ])
      setOrbat(loaded.orbat)
      setAircraftCategories(aircraftCats)
      setAir({
        ...loaded.air,
        weapons: airWeaponsFromBooks(loaded.air, arsenalLoaded.arsenal, weaponCategories, forceServiceIdForBook(forceServices, 'AIR')),
      })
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
    return <Alert severity="warning">No standard ORBAT yet.</Alert>
  }

  if (tab === 'aircraft') {
    return (
      <Stack spacing={0.75}>
        {!air.aircraft.length ? <Typography variant="body2" color="text.secondary">No aircraft types yet.</Typography> : null}
        {sortAlpha(air.aircraft, (row) => row.name).map((row) => (
          <EntityCard
            key={row.id}
            title={row.name}
            meta={[
              row.short_name,
              aircraftCategories.find((choice) => String(choice.id) === String(row.category))?.label,
            ].filter(Boolean).join(' · ') || undefined}
            onClick={() => onOpen('aircraft', row.id)}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen('aircraft', row.id)} /> : null}
          />
        ))}
      </Stack>
    )
  }

  if (tab === 'categories') {
    return (
      <ServiceArsenalList
        sideId={sideId}
        service="AIR"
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
        service="AIR"
        kind="weapons"
        canEdit={canEdit}
        onOpen={(id) => onOpen('weapons', id)}
      />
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
    <Stack spacing={1.5} sx={{ width: '100%', maxWidth: 'none' }}>
      <QtyMatrix
        title="Aircraft holdings"
        rows={draft.aircraft.map((row) => {
          const qty = draft.holdings.aircraft.find((item) => String(item.typeId) === String(row.id))?.quantity || 0
          const used = allottedQty(draft.aircraftAllotments, row.id)
          return {
            id: row.id,
            label: `${row.name} · left ${Math.max(0, qty - used)}`,
            value: qty,
            min: used,
          }
        })}
        disabled={disabled}
        emptyLabel="No aircraft types yet."
        onChange={(id, value) => {
          const used = allottedQty(draft.aircraftAllotments, id)
          const nextQty = Math.max(used, Number(value) || 0)
          setDraft({
            ...draft,
            holdings: {
              ...draft.holdings,
              aircraft: setHolding(draft.holdings.aircraft, id, nextQty),
            },
          })
        }}
      />
      <QtyMatrix
        title="Weapon holdings"
        rows={draft.weapons.map((row) => {
          const qty = draft.holdings.weapons.find((item) => String(item.typeId) === String(row.id))?.quantity || 0
          const used = allottedQty(draft.weaponAllotments, row.id)
          return {
            id: row.id,
            label: `${row.name} · left ${Math.max(0, qty - used)}`,
            value: qty,
            min: used,
          }
        })}
        disabled={disabled}
        emptyLabel="No weapons yet."
        onChange={(id, value) => {
          const used = allottedQty(draft.weaponAllotments, id)
          const nextQty = Math.max(used, Number(value) || 0)
          setDraft({
            ...draft,
            holdings: {
              ...draft.holdings,
              weapons: setHolding(draft.holdings.weapons, id, nextQty),
            },
          })
        }}
      />
      <IconAction
        label="Save Holdings"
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
  const [aircraftId, setAircraftId] = useState(sortAlpha(air.aircraft, (row) => row.name)[0]?.id || '')
  const [addWeaponId, setAddWeaponId] = useState('')
  const [addQty, setAddQty] = useState('1')

  useEffect(() => {
    setDraft(air)
    if (!air.aircraft.some((row) => String(row.id) === String(aircraftId))) {
      setAircraftId(sortAlpha(air.aircraft, (row) => row.name)[0]?.id || '')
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
      setAddWeaponId(sortAlpha(availableWeapons, (row) => row.name)[0]?.id || '')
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
    if (!aircraftId || !addWeaponId || !Number.isInteger(qty) || qty < 1) {
      push('Aircraft, Weapon, And Quantity Are Required.', 'error')
      return
    }
    setQty(addWeaponId, qty)
    setAddQty('1')
  }

  const removeWeapon = (weaponId) => setQty(weaponId, 0)

  if (!draft.aircraft.length || !draft.weapons.length) {
    return (
      <Typography variant="body2" color="text.secondary">No aircraft or weapons yet.</Typography>
    )
  }

  return (
    <Stack spacing={1.25} sx={{ width: '100%', maxWidth: 'none' }}>
      <SearchSelect
        size="small"
        label="Aircraft"
        options={sortAlpha(draft.aircraft, (row) => row.name)}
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
        <Typography variant="body2" color="text.secondary">No weapons on this aircraft yet.</Typography>
      ) : (
        <Stack spacing={0.5}>
          {sortAlpha(loadout, (row) => draft.weapons.find((item) => String(item.id) === String(row.weaponId))?.name || '').map((row) => {
            const weapon = draft.weapons.find((item) => String(item.id) === String(row.weaponId))
            return (
              <Stack key={row.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Typography variant="body2" noWrap sx={{ flex: 1 }} title={weapon?.name}>
                  {weapon?.name || 'Weapon'}
                </Typography>
                <TextField
                  size="small"
                  type="number"
                  label="Qty"
                  value={row.quantity}
                  disabled={disabled}
                  inputProps={{ min: 1, step: 1 }}
                  sx={{ width: 96 }}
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

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: 'center' }}>
        <SearchSelect
          size="small"
          label="Weapon"
          options={availableWeapons}
          value={addWeaponId}
          onChange={setAddWeaponId}
          getOptionLabel={(row) => row.name}
          getOptionValue={(row) => row.id}
          disabled={disabled || !availableWeapons.length}
        />
        <TextField
          size="small"
          type="number"
          label="Qty"
          value={addQty}
          disabled={disabled || !addWeaponId}
          inputProps={{ min: 1, step: 1 }}
          sx={{ width: { sm: 96 } }}
          onChange={(event) => setAddQty(event.target.value)}
        />
        <IconAction
          label="Add"
          icon={<AddIcon fontSize="small" />}
          disabled={disabled || !addWeaponId}
          onClick={addWeapon}
        />
      </Stack>

      <IconAction
        label="Save Weapon Config"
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
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const [orbat, setOrbat] = useState(null)
  const [air, setAir] = useState(emptyAirBook())
  const [categories, setCategories] = useState(EMPTY_LIST)
  const [subTypes, setSubTypes] = useState(EMPTY_LIST)
  const [roles, setRoles] = useState(EMPTY_LIST)
  const [draft, setDraft] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, cats, subs, roleRows] = await Promise.all([
          loadAirBook(sideId),
          listEnumChoices('aircraft-category', sideId),
          listEnumChoices('aircraft-sub-type', sideId),
          listEnumChoices('aircraft-role', sideId),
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
          category: cats[0]?.id || '',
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

  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => clearFieldError(current, key))
  }

  const save = async () => {
    const nextErrors = {}
    if (!draft.name.trim()) nextErrors.name = requiredError('Name')
    if (!draft.category) nextErrors.category = requiredError('Category')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      push(FORM_FIX_MESSAGE, 'error')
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

  const remember = (setter) => (created) => {
    setter((current) => (current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])))
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Aircraft', creating)} onClick={() => navigate(`/standard/air?tab=aircraft&sideId=${sideId}`)} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <FormGrid>
          <FormTextField required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} fieldError={errors.name} />
          <FormTextField label="Short Name" value={draft.short_name || ''} onChange={(e) => set('short_name', e.target.value)} />
        </FormGrid>
        <FormGrid>
          <EnumChoiceField
            listKey="aircraft-category"
            required
            label="Category"
            options={categories}
            value={draft.category || ''}
            error={Boolean(errors.category)}
            helperText={errors.category}
            onChange={(categoryId) => set('category', categoryId)}
            canAdd={canAddEnum}
            sideId={sideId}
            onAdded={remember(setCategories)}
          />
          <EnumChoiceField
            listKey="aircraft-sub-type"
            label="Sub Type"
            clearLabel="None"
            options={subTypes}
            value={draft.sub_type || ''}
            onChange={(subTypeId) => set('sub_type', subTypeId)}
            canAdd={canAddEnum}
            sideId={sideId}
            onAdded={remember(setSubTypes)}
          />
        </FormGrid>
        <EnumChoiceField
          listKey="aircraft-role"
          multiple
          label="Roles"
          options={roles}
          value={Array.isArray(draft.roles) ? draft.roles : []}
          onChange={(roleIds) => set('roles', Array.isArray(roleIds) ? roleIds : [])}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={remember(setRoles)}
        />
        <FormGrid>
          <FormTextField type="number" label="Min Flying Speed" value={numOrEmpty(draft.min_flying_speed)} onChange={(e) => set('min_flying_speed', e.target.value)} />
          <FormTextField type="number" label="Max Flying Speed" value={numOrEmpty(draft.max_flying_speed)} onChange={(e) => set('max_flying_speed', e.target.value)} />
          <FormTextField type="number" label="Endurance Hours" value={numOrEmpty(draft.endurance_hours)} onChange={(e) => set('endurance_hours', e.target.value)} />
          <FormTextField type="number" label="Hard Points" value={numOrEmpty(draft.hard_points)} onChange={(e) => set('hard_points', e.target.value)} />
          <FormTextField type="number" label="Min Altitude" value={numOrEmpty(draft.min_altitude)} onChange={(e) => set('min_altitude', e.target.value)} />
          <FormTextField type="number" label="Max Altitude" value={numOrEmpty(draft.max_altitude)} onChange={(e) => set('max_altitude', e.target.value)} />
          <FormTextField type="number" label="Fuel Capacity" value={numOrEmpty(draft.fuel_capacity)} onChange={(e) => set('fuel_capacity', e.target.value)} />
          <FormTextField type="number" label="Radar Range" value={numOrEmpty(draft.radar_range)} onChange={(e) => set('radar_range', e.target.value)} />
          <FormTextField type="number" label="ROC (Km)" value={numOrEmpty(draft.roc_km)} onChange={(e) => set('roc_km', e.target.value)} />
          <FormTextField type="number" label="ROD" value={numOrEmpty(draft.rod)} onChange={(e) => set('rod', e.target.value)} />
        </FormGrid>
        <FormControlLabel
          control={<Checkbox checked={Boolean(draft.has_high_flying_capacity)} onChange={(e) => set('has_high_flying_capacity', e.target.checked)} />}
          label="Has High Flying Capacity"
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

export function AirHubPage() {
  return <AirHub />
}

export function AirAircraftEditorPage() {
  return <AircraftEditor />
}

