import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Checkbox,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { EnumSelect } from '../../shared/ui/EnumSelect'
import { EditorColumn, FormGrid } from '../../shared/ui/FormGrid'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FormTextField } from '../../shared/ui/FormTextField'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { StandardDataHub } from '../../shared/ui/StandardDataHub'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { get } from '../../shared/api/http'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { clearFieldError, FORM_FIX_MESSAGE, hasFormErrors } from '../../shared/lib/formErrors'
import {
  DEFAULT_SPEED_UNIT,
  SPEED_UNITS,
  formatSpeed,
  fromMps,
  kmToMetres,
  metresToKm,
  roundSpeed,
  speedUnitOrDefault,
  toMps,
} from '../../shared/lib/units'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadMiscBook, saveMiscBook } from './miscApi'
import { catalogueFormErrors, emptyMiscBook, removeById, uid, upsertById } from './miscModel'

const TABS = [
  { id: 'lrv', label: 'LRV', code: FunctionalityCodes.MANAGE_LRV },
  { id: 'radars', label: 'Radar', code: FunctionalityCodes.MANAGE_RADAR },
  { id: 'sagw', label: 'SAGW', code: FunctionalityCodes.MANAGE_SAGW },
  { id: 'uav', label: 'UAV', code: FunctionalityCodes.MANAGE_UAV },
  { id: 'ucav', label: 'UCAV', code: FunctionalityCodes.MANAGE_UCAV },
]

const CATALOGUE_ROUTES = Object.freeze(TABS.map((tab) => tab.id))

function catalogueListPath(route, sideId) {
  return `/standard/${route}${sideId ? `?sideId=${encodeURIComponent(sideId)}` : ''}`
}

function catalogueEditorPath(route, id, sideId) {
  return `/standard/${route}/${id}${sideId ? `?sideId=${encodeURIComponent(sideId)}` : ''}`
}

function validCatalogue(value) {
  return CATALOGUE_ROUTES.includes(value) ? value : 'lrv'
}

const CATALOGUE = {
  lrv: {
    key: 'lrv',
    route: 'lrv',
    prefix: 'lrv',
    enums: [
      { field: 'typeId', listKey: 'lrv-type', label: 'Flight Profile' },
      { field: 'explosiveTypeId', listKey: 'lrv-explosive-type', label: 'Explosive Type' },
      { field: 'launchPlatformId', listKey: 'launch-platform', label: 'Launch Platform' },
    ],
    kmFields: [{ ui: 'rangeKm', stored: 'rangeM', label: 'Range (Km)' }],
    numbers: [
      { field: 'payload', label: 'Payload (Kg)', min: 0 },
      { field: 'cepM', label: 'CEP (M)', min: 0 },
      { field: 'sskp', label: 'SSKP (0-1)', min: 0, max: 1 },
    ],
    speedKey: 'speedMps',
    speedLabel: 'Speed',
  },
  radars: {
    key: 'radars',
    route: 'radars',
    prefix: 'radar',
    enums: [
      { field: 'radarTypeId', listKey: 'radar-type', label: 'Radar Type' },
      { field: 'frequencyBandId', listKey: 'radar-frequency-band', label: 'Frequency Band' },
    ],
    numbers: [
      { field: 'elevationCoverageDeg', label: 'Elevation Coverage (Degrees)' },
      { field: 'maxHeightM', label: 'Max Height (M)', min: 0 },
      { field: 'maxRangeM', label: 'Max Range (M)', min: 0 },
      { field: 'antennaHeightM', label: 'Antenna Height (M)', min: 0 },
    ],
    flags: [
      { field: 'recuperable', label: 'Recuperable' },
      { field: 'mobile', label: 'Mobile' },
    ],
  },
  sagw: {
    key: 'sagw',
    route: 'sagw',
    prefix: 'sagw',
    numbers: [
      { field: 'detectionRangeM', label: 'Detection Range (M)', min: 0 },
      { field: 'engageRangeM', label: 'Engagement Range (M)', min: 0 },
      { field: 'killRangeM', label: 'Kill Range (M)', min: 0 },
      { field: 'pkAbove3000', label: 'Kill Probability Above 3000 M', min: 0, max: 1 },
      { field: 'pk1000To3000', label: 'Kill Probability 1000-3000 M', min: 0, max: 1 },
      { field: 'pk300To1000', label: 'Kill Probability 300-1000 M', min: 0, max: 1 },
      { field: 'pkBelow300', label: 'Kill Probability Below 300 M', min: 0, max: 1 },
      { field: 'antennaHeightM', label: 'Antenna Height (M)', min: 0 },
    ],
  },
  uav: {
    key: 'uav',
    route: 'uav',
    prefix: 'uav',
    enums: [
      { field: 'typeId', listKey: 'uav-type', label: 'UAV Type' },
    ],
    kmFields: [
      { ui: 'rangeKm', stored: 'rangeM', label: 'Range (Km)' },
      { ui: 'sensorRangeKm', stored: 'sensorRangeM', label: 'Sensor Range (Km)' },
    ],
    numbers: [
      { field: 'enduranceHours', label: 'Endurance (Hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min Altitude (M)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max Altitude (M)', min: 0 },
    ],
    speedKey: 'maxSpeedMps',
    speedLabel: 'Max Speed',
  },
  ucav: {
    key: 'ucav',
    route: 'ucav',
    prefix: 'ucav',
    enums: [
      { field: 'typeId', listKey: 'ucav-type', label: 'UCAV Type' },
      { field: 'explosiveTypeId', listKey: 'lrv-explosive-type', label: 'Explosive Type' },
    ],
    kmFields: [
      { ui: 'combatRangeKm', stored: 'combatRangeM', label: 'Combat Range (Km)' },
      { ui: 'sensorRangeKm', stored: 'sensorRangeM', label: 'Sensor Range (Km)' },
    ],
    numbers: [
      { field: 'enduranceHours', label: 'Endurance (Hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min Altitude (M)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max Altitude (M)', min: 0 },
      { field: 'payload', label: 'Payload (Kg)', min: 0 },
    ],
    speedKey: 'maxSpeedMps',
    speedLabel: 'Max Speed',
  },
}

function blankDraft(def) {
  const row = {
    id: uid(def.prefix),
    name: '',
    quantity: '',
    speedUnit: DEFAULT_SPEED_UNIT,
    speedValue: '',
    speedMps: null,
  }
  ;(def.enums || []).forEach((field) => { row[field.field] = '' })
  ;(def.kmFields || []).forEach((field) => { row[field.ui] = '' })
  ;(def.numbers || []).forEach((field) => { row[field.field] = '' })
  ;(def.flags || []).forEach((field) => { row[field.field] = false })
  return row
}

function draftFromStored(def, row) {
  const draft = { ...blankDraft(def), ...row, quantity: row.quantity ?? '' }
  ;(def.kmFields || []).forEach((field) => {
    draft[field.ui] = metresToKm(row[field.stored])
  })
  if (def.speedKey) {
    draft.speedUnit = speedUnitOrDefault(row.speedUnit)
    draft.speedMps = row[def.speedKey] == null || row[def.speedKey] === '' ? null : Number(row[def.speedKey])
    draft.speedValue = fromMps(draft.speedMps, draft.speedUnit)
  }
  return draft
}

function nextRowsForErrors(list, row) {
  const next = [...(list || [])]
  const index = next.findIndex((item) => String(item.id) === String(row.id))
  if (index >= 0) next[index] = { ...next[index], ...row }
  else next.push(row)
  return next
}

function storedFromDraft(def, draft) {
  const row = {
    id: draft.id,
    name: String(draft.name || '').trim(),
    quantity: parseNum(draft.quantity),
  }
  ;(def.enums || []).forEach((field) => {
    row[field.field] = draft[field.field] === '' || draft[field.field] == null ? '' : Number(draft[field.field])
  })
  ;(def.kmFields || []).forEach((field) => {
    row[field.stored] = kmToMetres(draft[field.ui])
  })
  ;(def.numbers || []).forEach((field) => {
    row[field.field] = parseNum(draft[field.field])
  })
  ;(def.flags || []).forEach((field) => {
    row[field.field] = Boolean(draft[field.field])
  })
  if (def.speedKey) {
    row.speedUnit = speedUnitOrDefault(draft.speedUnit)
    const entered = roundSpeed(draft.speedValue)
    row[def.speedKey] = draft.speedMps != null && Number.isFinite(Number(draft.speedMps))
      ? Number(draft.speedMps)
      : toMps(entered, row.speedUnit)
  }
  return row
}

function cardMeta(row, def, choices) {
  const labels = []
  if (row.quantity != null && row.quantity !== '') labels.push(`Qty ${row.quantity}`)
  ;(def.enums || []).forEach((field) => {
    const id = row[field.field]
    if (id == null || id === '') return
    const found = (choices[field.listKey] || EMPTY_LIST).find((choice) => String(choice.id) === String(id))
    if (found?.label) labels.push(found.label)
  })
  return labels.join(' · ')
}

function CatalogueHub({ kind }) {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const functionalities = session?.functionalities
  const tabMeta = TABS.find((item) => item.id === kind)
  const canManage = Boolean(tabMeta && hasFunctionality(functionalities, tabMeta.code))
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const canEdit = canManage

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const rows = ((await get('/sides')) || EMPTY_LIST).filter((side) => side.kind === 'side')
        if (!live) return
        setSides(rows)
        if (!sideId && rows[0]) {
          setSearchParams({ sideId: String(rows[0].id) }, { replace: true })
        }
      } catch (error) {
        if (!live) return
        setSides(EMPTY_LIST)
        push(error?.message || 'Sides could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [push, setSearchParams, sideId])

  if (!canManage) {
    return (
      <ExerciseLayout>
        <Typography variant="body2" color="text.secondary">No catalogues yet.</Typography>
      </ExerciseLayout>
    )
  }
  if (!sides) return <LoadingState label="Loading sides" />

  const catalogue = CATALOGUE[kind]
  const createAction = catalogue && canEdit ? (
    <CreateAction
      label={formModeTitle(tabMeta?.label || 'Record', true)}
      onClick={() => navigate(catalogueEditorPath(catalogue.route, 'new', sideId))}
    />
  ) : null

  return (
    <StandardDataHub
      sides={sides}
      sideId={sideId}
      onSideChange={(id) => setSearchParams({ sideId: id })}
      tabs={[]}
      canEdit={canEdit}
      createAction={createAction}
    >
      <MiscSideBook
        sideId={sideId}
        tab={kind}
        canEdit={canEdit}
        onOpen={(route, id) => navigate(catalogueEditorPath(route, id, sideId))}
      />
    </StandardDataHub>
  )
}

function MiscSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [misc, setMisc] = useState(emptyMiscBook())
  const [choices, setChoices] = useState({})

  const reload = useCallback(async () => {
    try {
      const loaded = await loadMiscBook(sideId)
      setOrbat(loaded.orbat)
      setMisc(loaded.misc)
    } catch (error) {
      setOrbat(null)
      setMisc(emptyMiscBook())
      push(error?.message || 'Catalogue data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  useEffect(() => {
    let live = true
    const fields = CATALOGUE[tab]?.enums || []
    ;(async () => {
      try {
        const lists = await Promise.all(fields.map((field) => listEnumChoices(field.listKey, sideId)))
        if (!live) return
        const next = {}
        fields.forEach((field, index) => { next[field.listKey] = lists[index] || EMPTY_LIST })
        setChoices(next)
      } catch {
        if (live) setChoices({})
      }
    })()
    return () => { live = false }
  }, [sideId, tab])

  if (orbat === undefined) return <LoadingState label="Loading catalogue data" />
  if (!orbat) {
    return <Alert severity="warning">No standard ORBAT yet.</Alert>
  }

  const def = CATALOGUE[tab]
  if (!def) return null
  const rows = misc[def.key] || []
  return (
    <Stack spacing={0.75}>
      {!rows.length ? <Typography variant="body2" color="text.secondary">No entries yet.</Typography> : null}
      {sortAlpha(rows, (row) => row.name).map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={cardMeta(row, def, choices)}
          onClick={() => onOpen(def.route, row.id)}
          actions={canEdit ? (
            <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen(def.route, row.id)} />
          ) : null}
        />
      ))}
    </Stack>
  )
}

function MiscEditor({ kind }) {
  const def = CATALOGUE[kind]
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const creating = id === 'new'
  const [sideId, setSideId] = useState(searchParams.get('sideId') || '')
  const [sides, setSides] = useState(EMPTY_LIST)
  const [orbat, setOrbat] = useState(null)
  const [misc, setMisc] = useState(emptyMiscBook())
  const [choices, setChoices] = useState({})
  const [draft, setDraft] = useState(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (live) setSides((Array.isArray(rows) ? rows : EMPTY_LIST).filter((side) => side.kind === 'side'))
      })
      .catch(() => {
        if (live) setSides(EMPTY_LIST)
      })
    return () => { live = false }
  }, [])

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const enumFields = def.enums || []
        const [loaded, ...lists] = await Promise.all([
          loadMiscBook(sideId),
          ...enumFields.map((field) => listEnumChoices(field.listKey, sideId)),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setMisc(loaded.misc)
        const nextChoices = {}
        enumFields.forEach((field, index) => {
          nextChoices[field.listKey] = lists[index] || EMPTY_LIST
        })
        setChoices(nextChoices)
        const existing = (loaded.misc[def.key] || []).find((row) => String(row.id) === String(id))
        setDraft((prev) => {
          if (existing) return draftFromStored(def, existing)
          const base = prev || blankDraft(def)
          const clearedEnums = {}
          ;(def.enums || []).forEach((field) => { clearedEnums[field.field] = '' })
          return { ...base, ...clearedEnums }
        })
      } catch (error) {
        push(error?.message || 'Entry could not be loaded.', 'error')
        navigate(catalogueListPath(def.route, sideId))
      }
    })()
    return () => { live = false }
  }, [def, id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading" />

  const set = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => clearFieldError(current, key))
  }

  const setSpeed = (value) => {
    setDraft((current) => ({
      ...current,
      speedValue: value,
      speedMps: toMps(value, current.speedUnit),
    }))
    setErrors((current) => clearFieldError(current, 'speedValue'))
  }

  const commitSpeed = () => {
    setDraft((current) => {
      if (current.speedValue === '' || current.speedValue == null) {
        return { ...current, speedValue: '', speedMps: null }
      }
      const rounded = roundSpeed(current.speedValue)
      if (rounded == null) return current
      return {
        ...current,
        speedValue: formatSpeed(rounded),
        speedMps: toMps(rounded, current.speedUnit),
      }
    })
  }

  const changeSpeedUnit = (nextUnit) => {
    setDraft((current) => {
      const mps = current.speedMps != null && Number.isFinite(Number(current.speedMps))
        ? Number(current.speedMps)
        : toMps(current.speedValue, current.speedUnit)
      return {
        ...current,
        speedUnit: nextUnit,
        speedMps: mps,
        speedValue: mps == null ? current.speedValue : fromMps(mps, nextUnit),
      }
    })
    setErrors((current) => clearFieldError(clearFieldError(current, 'speedUnit'), 'speedValue'))
  }

  const save = async () => {
    const nextErrors = catalogueFormErrors(kind, draft)
    if (!sideId) nextErrors.sideId = 'Side Is Required.'
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      push(FORM_FIX_MESSAGE, 'error')
      return
    }
    setBusy(true)
    try {
      const row = storedFromDraft(def, draft)
      const next = {
        ...misc,
        [def.key]: upsertById(misc[def.key], row),
      }
      await saveMiscBook(sideId, next, orbat)
      push(creating ? 'Created.' : 'Saved.', 'success')
      navigate(catalogueListPath(def.route, sideId))
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {}
      if (hasFormErrors(fieldErrors)) {
        const rows = nextRowsForErrors(misc[def.key], storedFromDraft(def, draft))
        const index = rows.findIndex((item) => String(item.id) === String(draft.id))
        const prefix = `${def.key}.${index}.`
        const mapped = {}
        Object.entries(fieldErrors).forEach(([key, message]) => {
          if (key.startsWith(prefix)) mapped[key.slice(prefix.length)] = message
          else if (!key.includes('.')) mapped[key] = message
        })
        setErrors(mapped)
      }
      push(error?.message || FORM_FIX_MESSAGE, 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = {
        ...misc,
        [def.key]: removeById(misc[def.key], draft.id),
      }
      await saveMiscBook(sideId, next, orbat)
      push('Removed.', 'success')
      navigate(catalogueListPath(def.route, sideId))
    } catch (error) {
      push(error?.message || 'Could not remove.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle(TABS.find((item) => item.id === def.route)?.label || 'Record', creating)} onClick={() => navigate(catalogueListPath(def.route, sideId))} disabled={busy} />
        <FormErrorSummary errors={errors} />
        <SearchSelect
          size="small"
          label="Side"
          options={sides}
          value={sideId}
          onChange={(next) => {
            setSideId(next === '' ? '' : String(next))
            setErrors((current) => clearFieldError(current, 'sideId'))
          }}
          getOptionLabel={(side) => side.name}
          getOptionValue={(side) => String(side.id)}
          disabled={busy || !creating}
          disableClearable
          error={Boolean(errors.sideId)}
          helperText={errors.sideId}
        />
        <FormTextField required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} fieldError={errors.name} />
        {(def.enums || []).map((field) => (
          <EnumChoiceField
            key={field.field}
            listKey={field.listKey}
            label={field.label}
            required
            options={choices[field.listKey] || EMPTY_LIST}
            value={draft[field.field] || ''}
            onChange={(next) => set(field.field, next === '' ? '' : Number(next))}
            canAdd={canAddEnum}
            sideId={sideId}
            disabled={busy}
            error={Boolean(errors[field.field])}
            helperText={errors[field.field]}
            onAdded={(created) => {
              setChoices((current) => {
                const list = current[field.listKey] || []
                if (list.some((row) => String(row.id) === String(created.id))) return current
                return { ...current, [field.listKey]: sortEnumChoices([...list, created]) }
              })
            }}
          />
        ))}
        {def.speedKey ? (
          <FormGrid>
            <FormTextField
              type="number"
              label={def.speedLabel}
              value={numOrEmpty(draft.speedValue)}
              onChange={(e) => setSpeed(e.target.value)}
              onBlur={commitSpeed}
              fieldError={errors.speedValue || errors[def.speedKey]}
              inputProps={{ min: 0, step: '0.01' }}
            />
            <EnumSelect
              label="Speed Unit"
              options={SPEED_UNITS}
              value={draft.speedUnit || DEFAULT_SPEED_UNIT}
              onChange={changeSpeedUnit}
              required
              error={Boolean(errors.speedUnit)}
              helperText={errors.speedUnit}
            />
          </FormGrid>
        ) : null}
        <FormGrid>
          {(def.kmFields || []).map((field) => (
            <FormTextField
              key={field.ui}
              type="number"
              label={field.label}
              value={numOrEmpty(draft[field.ui])}
              onChange={(e) => set(field.ui, e.target.value)}
              fieldError={errors[field.ui] || errors[field.stored]}
              inputProps={{ min: 0, step: 'any' }}
            />
          ))}
          {(def.numbers || []).map((field) => (
            <FormTextField
              key={field.field}
              type="number"
              label={field.label}
              value={numOrEmpty(draft[field.field])}
              onChange={(e) => set(field.field, e.target.value)}
              fieldError={errors[field.field]}
              inputProps={{
                ...(field.min != null ? { min: field.min } : {}),
                ...(field.max != null ? { max: field.max } : {}),
                step: 'any',
              }}
            />
          ))}
        </FormGrid>
        {(def.flags || []).map((field) => (
          <FormControlLabel
            key={field.field}
            control={(
              <Checkbox
                checked={Boolean(draft[field.field])}
                onChange={(event) => set(field.field, event.target.checked)}
              />
            )}
            label={field.label}
          />
        ))}
        <FormTextField
          required
          type="number"
          label="Quantity"
          value={numOrEmpty(draft.quantity)}
          onChange={(e) => set('quantity', e.target.value)}
          fieldError={errors.quantity}
          inputProps={{ min: 0, step: 1 }}
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

export function LrvHubPage() {
  return <CatalogueHub kind="lrv" />
}

export function RadarHubPage() {
  return <CatalogueHub kind="radars" />
}

export function SagwHubPage() {
  return <CatalogueHub kind="sagw" />
}

export function UavHubPage() {
  return <CatalogueHub kind="uav" />
}

export function UcavHubPage() {
  return <CatalogueHub kind="ucav" />
}

export function MiscHubRedirect() {
  const [searchParams] = useSearchParams()
  return <Navigate to={catalogueListPath(validCatalogue(searchParams.get('tab') || 'lrv'), searchParams.get('sideId') || '')} replace />
}

export function MiscEditorRedirect({ catalogue }) {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  return <Navigate to={catalogueEditorPath(validCatalogue(catalogue), id, searchParams.get('sideId') || '')} replace />
}

export function MiscLrvEditorPage() {
  return <MiscEditor kind="lrv" />
}

export function MiscRadarEditorPage() {
  return <MiscEditor kind="radars" />
}

export function MiscSagwEditorPage() {
  return <MiscEditor kind="sagw" />
}

export function MiscUavEditorPage() {
  return <MiscEditor kind="uav" />
}

export function MiscUcavEditorPage() {
  return <MiscEditor kind="ucav" />
}
