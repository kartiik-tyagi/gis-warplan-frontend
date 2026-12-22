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
import { QtyMatrix } from '../../shared/ui/QtyMatrix'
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
import { ServiceArsenalList } from '../arsenal/ArsenalPages'
import { loadArsenalBook } from '../arsenal/arsenalApi'
import { forceServiceIdForBook, weaponsForService } from '../arsenal/arsenalModel'
import { loadNavalBook, saveNavalBook } from './navalApi'
import {
  assertUniqueNavalWeapons,
  emptyNavalBook,
  holdingQty,
  NAVAL_ARMED_KEYS,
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
    entity: 'Aircraft',
    prefix: 'nac',
    route: 'aircraft',
    enumKey: 'naval-aircraft-role',
    enumField: 'role',
    enumLabel: 'Role',
    armed: true,
    fields: [
      { key: 'endurance_hours', label: 'Endurance Hours' },
      { key: 'range_nm', label: 'Range (Nm)' },
      { key: 'potential', label: 'Base Potential' },
    ],
  },
  helicopters: {
    key: 'helicopters',
    entity: 'Helicopter',
    prefix: 'nh',
    route: 'helicopters',
    enumKey: 'naval-helicopter-role',
    enumField: 'role',
    enumLabel: 'Role',
    armed: true,
    fields: [
      { key: 'endurance_hours', label: 'Endurance Hours' },
      { key: 'range_nm', label: 'Range (Nm)' },
      { key: 'potential', label: 'Base Potential' },
    ],
  },
  surface: {
    key: 'surfaceClasses',
    entity: 'Surface Class',
    prefix: 'sfc',
    route: 'surface',
    enumKey: 'surface-vessel-type',
    enumField: 'vesselType',
    enumLabel: 'Vessel Type',
    armed: true,
    fields: [
      { key: 'speed_knots', label: 'Speed (Kt)' },
      { key: 'displacement_t', label: 'Displacement (T)' },
      { key: 'potential', label: 'Base Potential' },
    ],
  },
  submarines: {
    key: 'submarineClasses',
    entity: 'Submarine Class',
    prefix: 'ssc',
    route: 'submarines',
    enumKey: 'submarine-class-type',
    enumField: 'submarineType',
    enumLabel: 'Submarine Type',
    armed: true,
    fields: [
      { key: 'speed_knots', label: 'Speed (Kt)' },
      { key: 'potential', label: 'Base Potential' },
    ],
  },
  systems: {
    key: 'subSurfaceSystems',
    entity: 'Sub-surface System',
    prefix: 'sss',
    route: 'systems',
    enumKey: 'subsurface-system-type',
    enumField: 'systemType',
    enumLabel: 'System Type',
    fields: [
      { key: 'detection_range_nm', label: 'Detection Range (Nm)' },
      { key: 'potential', label: 'Potential' },
    ],
  },
  mines: {
    key: 'mines',
    entity: 'Mine',
    prefix: 'mine',
    route: 'mines',
    enumKey: 'naval-mine-type',
    enumField: 'mineType',
    enumLabel: 'Mine Type',
    fields: [
      { key: 'potential', label: 'Potential' },
    ],
  },
}

/** `typeChoices` are the enum choices for the tab; the row stores the choice id. */
function cardMeta(row, def, typeChoices) {
  const bits = []
  if (row.short_name) bits.push(row.short_name)
  const typeId = row[def.enumField]
  if (typeId != null && typeId !== '') {
    const label = (typeChoices || []).find((choice) => String(choice.id) === String(typeId))?.label
    if (label) bits.push(label)
  }
  if (row.potential != null && row.potential !== '') bits.push(`P ${row.potential}`)
  return bits.join(' · ') || undefined
}

function NavalHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_NAVAL)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'aircraft'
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

  const catalogue = CATALOGUE[tab]
  let createAction = null
  if (catalogue) {
    createAction = (
      <CreateAction
        label={formModeTitle(catalogue.entity || TABS.find((item) => item.id === tab)?.label || 'Record', true)}
        onClick={() => navigate(`/standard/naval/${catalogue.route}/new?sideId=${sideId}`)}
      />
    )
  } else if (tab === 'categories') {
    createAction = <CreateAction label="Create Category" onClick={() => navigate(`/standard/naval/categories/new?sideId=${sideId}`)} />
  } else if (tab === 'weapons') {
    createAction = <CreateAction label="Create Weapon" onClick={() => navigate(`/standard/naval/weapons/new?sideId=${sideId}`)} />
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
      <NavalSideBook
        sideId={sideId}
        tab={tab}
        canEdit={canEdit}
        onOpen={(kind, id) => navigate(`/standard/naval/${kind}/${id}?sideId=${sideId}`)}
      />
    </StandardDataHub>
  )
}

function NavalSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [naval, setNaval] = useState(emptyNavalBook())
  const [busy, setBusy] = useState(false)
  const [typeChoices, setTypeChoices] = useState(EMPTY_LIST)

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

  useEffect(() => {
    const enumKey = CATALOGUE[tab]?.enumKey
    if (!enumKey) {
      setTypeChoices(EMPTY_LIST)
      return undefined
    }
    let live = true
    listEnumChoices(enumKey, sideId)
      .then((rows) => { if (live) setTypeChoices(rows) })
      .catch(() => { if (live) setTypeChoices(EMPTY_LIST) })
    return () => { live = false }
  }, [sideId, tab])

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
    return <Alert severity="warning">No standard ORBAT yet.</Alert>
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
    <Stack spacing={0.75}>
      {!rows.length ? <Typography variant="body2" color="text.secondary">No entries yet.</Typography> : null}
      {sortAlpha(rows, (row) => row.name).map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={cardMeta(row, def, typeChoices)}
          onClick={() => onOpen(def.route, row.id)}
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
    <Stack spacing={1.5} sx={{ width: '100%', maxWidth: 'none' }}>
      {sections.map((section) => (
        <QtyMatrix
          key={section.key}
          title={section.label}
          rows={section.catalogue.map((row) => ({
            id: row.id,
            label: row.name,
            value: holdingQty(draft.holdings[section.key], row.id),
          }))}
          disabled={disabled}
          onChange={(id, value) => {
            const nextQty = Math.max(0, Number(value) || 0)
            setDraft({
              ...draft,
              holdings: {
                ...draft.holdings,
                [section.key]: setHolding(draft.holdings[section.key], id, nextQty),
              },
            })
          }}
        />
      ))}
      <IconAction
        label="Save Holdings"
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
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const armed = Boolean(def.armed) || NAVAL_ARMED_KEYS.includes(def.key)
  const [orbat, setOrbat] = useState(null)
  const [naval, setNaval] = useState(emptyNavalBook())
  const [choices, setChoices] = useState(EMPTY_LIST)
  const [navalWeapons, setNavalWeapons] = useState(EMPTY_LIST)
  const [arsenal, setArsenal] = useState({ weapons: [] })
  const [draft, setDraft] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, enumChoices, arsenalLoaded, forceServices] = await Promise.all([
          loadNavalBook(sideId),
          listEnumChoices(def.enumKey, sideId),
          armed ? loadArsenalBook(sideId) : Promise.resolve({ arsenal: { weapons: [] } }),
          armed ? listEnumChoices('force-service').catch(() => EMPTY_LIST) : Promise.resolve(EMPTY_LIST),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setNaval(loaded.naval)
        setChoices(enumChoices)
        setArsenal(arsenalLoaded.arsenal)
        setNavalWeapons(armed ? weaponsForService(arsenalLoaded.arsenal, forceServiceIdForBook(forceServices, 'NAVAL')) : EMPTY_LIST)
        const existing = (loaded.naval[def.key] || []).find((row) => String(row.id) === String(id))
        const blank = { id: uid(def.prefix), name: '', short_name: '', potential: 0, weapons: [] }
        blank[def.enumField] = enumChoices[0]?.id || ''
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

  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => clearFieldError(current, key))
  }

  const save = async () => {
    const nextErrors = {}
    if (!draft.name.trim()) nextErrors.name = requiredError('Name')
    if (!draft[def.enumField]) nextErrors[def.enumField] = requiredError(def.enumLabel)
    const potential = parseNum(draft.potential)
    if (potential == null || potential < 0) nextErrors.potential = formError('Potential must be zero or more.')
    if (armed) {
      try {
        assertUniqueNavalWeapons((draft.weapons || []).filter((w) => w.weaponId))
      } catch (error) {
        nextErrors.weapons = formError(error.message)
      }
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
      <EditorColumn>
        <StickyBack title={formModeTitle(def.entity || 'Record', creating)} onClick={() => navigate(`/standard/naval?tab=${def.route}&sideId=${sideId}`)} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <FormGrid>
          <FormTextField required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} fieldError={errors.name} />
          <FormTextField label="Short Name" value={draft.short_name || ''} onChange={(e) => set('short_name', e.target.value)} />
        </FormGrid>
        <EnumChoiceField
          listKey={def.enumKey}
          required
          label={def.enumLabel}
          options={choices}
          value={draft[def.enumField] || ''}
          error={Boolean(errors[def.enumField])}
          helperText={errors[def.enumField]}
          onChange={(typeId) => set(def.enumField, typeId)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setChoices((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        <FormGrid>
          {def.fields.map((field) => (
            <FormTextField
              key={field.key}
              type="number"
              required={field.key === 'potential'}
              label={field.label}
              value={numOrEmpty(draft[field.key])}
              onChange={(e) => set(field.key, e.target.value)}
              fieldError={errors[field.key]}
              inputProps={field.key === 'potential' ? { min: 0 } : undefined}
            />
          ))}
        </FormGrid>
        {armed ? (
          <WeaponPackageEditor
            weapons={draft.weapons || []}
            arsenalWeapons={navalWeapons}
            arsenal={arsenal}
            basePotential={parseNum(draft.potential) ?? 0}
            emptyHint="No NAVAL weapons yet."
            onChange={(next) => set('weapons', next)}
            onWarn={(message) => push(message, 'warning')}
          />
        ) : null}
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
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
