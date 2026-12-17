import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Checkbox,
  FormControlLabel,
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
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { StandardDataHub } from '../../shared/ui/StandardDataHub'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { get } from '../../shared/api/http'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadMiscBook, saveMiscBook } from './miscApi'
import { emptyMiscBook, removeById, uid, upsertById } from './miscModel'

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
      { field: 'typeId', listKey: 'lrv-type', label: 'Type' },
      { field: 'explosiveTypeId', listKey: 'lrv-explosive-type', label: 'Explosive type' },
    ],
    numbers: [
      { field: 'rangeM', label: 'Range (m)', min: 0 },
      { field: 'payload', label: 'Payload' },
      { field: 'cepM', label: 'CEP (m)', min: 0 },
      { field: 'speedMps', label: 'Speed (m/s)', min: 0 },
      { field: 'sskp', label: 'SSKP (0–1)', min: 0, max: 1 },
    ],
  },
  radars: {
    key: 'radars',
    route: 'radars',
    prefix: 'radar',
    enums: [
      { field: 'radarTypeId', listKey: 'radar-type', label: 'Radar type' },
      { field: 'frequencyBandId', listKey: 'radar-frequency-band', label: 'Frequency band' },
    ],
    numbers: [
      { field: 'elevationCoverageDeg', label: 'Elevation coverage (degrees)' },
      { field: 'maxHeightM', label: 'Max height (m)', min: 0 },
      { field: 'maxRangeM', label: 'Max range (m)', min: 0 },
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
      { field: 'detectionRangeM', label: 'Detection range (m)', min: 0 },
      { field: 'engageRangeM', label: 'Engage range (m)', min: 0 },
      { field: 'killRangeM', label: 'Kill range (m)', min: 0 },
      { field: 'pkAbove3000', label: 'Kill probability above 3000 m', min: 0, max: 1 },
      { field: 'pk1000To3000', label: 'Kill probability 1000–3000 m', min: 0, max: 1 },
      { field: 'pk300To1000', label: 'Kill probability 300–1000 m', min: 0, max: 1 },
      { field: 'pkBelow300', label: 'Kill probability below 300 m', min: 0, max: 1 },
    ],
  },
  uav: {
    key: 'uav',
    route: 'uav',
    prefix: 'uav',
    enums: [
      { field: 'typeId', listKey: 'uav-type', label: 'Type' },
    ],
    numbers: [
      { field: 'maxSpeedMps', label: 'Max speed (m/s)', min: 0 },
      { field: 'rangeM', label: 'Range (m)', min: 0 },
      { field: 'enduranceHours', label: 'Endurance (hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min altitude (m)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max altitude (m)', min: 0 },
      { field: 'sensorRangeM', label: 'Sensor range (m)', min: 0 },
    ],
  },
  ucav: {
    key: 'ucav',
    route: 'ucav',
    prefix: 'ucav',
    enums: [
      { field: 'typeId', listKey: 'ucav-type', label: 'Type' },
    ],
    numbers: [
      { field: 'maxSpeedMps', label: 'Max speed (m/s)', min: 0 },
      { field: 'combatRangeM', label: 'Combat range (m)', min: 0 },
      { field: 'enduranceHours', label: 'Endurance (hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min altitude (m)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max altitude (m)', min: 0 },
      { field: 'payload', label: 'Payload' },
      { field: 'sensorRangeM', label: 'Sensor range (m)', min: 0 },
    ],
  },
}

function blankRow(def) {
  const row = { id: uid(def.prefix), name: '' }
  ;(def.enums || []).forEach((field) => { row[field.field] = '' })
  ;(def.numbers || []).forEach((field) => { row[field.field] = null })
  ;(def.flags || []).forEach((field) => { row[field.field] = false })
  return row
}

/** Enum labels for the row, resolved from the loaded choices by id. */
function cardMeta(row, def, choices) {
  const labels = (def.enums || [])
    .filter((field) => field.meta !== false)
    .map((field) => {
      const id = row[field.field]
      if (id == null || id === '') return ''
      const found = (choices[field.listKey] || EMPTY_LIST).find((choice) => String(choice.id) === String(id))
      return found?.label || ''
    })
    .filter(Boolean)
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
  // Side is editable while creating (it decides which side's catalogue the record joins and which
  // side-specific Type/Explosive choices are offered); on edit it is fixed to the record's side.
  const [sideId, setSideId] = useState(searchParams.get('sideId') || '')
  const [sides, setSides] = useState(EMPTY_LIST)
  const [orbat, setOrbat] = useState(null)
  const [misc, setMisc] = useState(emptyMiscBook())
  const [choices, setChoices] = useState({})
  const [draft, setDraft] = useState(null)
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
          if (existing) return { ...blankRow(def), ...existing }
          // Create: keep what has been typed, but drop side-specific enum picks (they belong to the old side).
          const base = prev || blankRow(def)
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

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.name.trim()) {
      push('Name is required.', 'warning')
      return
    }
    const missingEnum = (def.enums || []).find((field) => !String(draft[field.field] || '').trim())
    if (missingEnum) {
      push(`${missingEnum.label} is required.`, 'warning')
      return
    }
    const missingNumber = (def.numbers || []).find((field) => field.required && parseNum(draft[field.field]) == null)
    if (missingNumber) {
      push(`${missingNumber.label} is required.`, 'warning')
      return
    }
    setBusy(true)
    try {
      const row = {
        ...draft,
        name: draft.name.trim(),
      }
      ;(def.numbers || []).forEach((field) => {
        row[field.field] = parseNum(draft[field.field])
      })
      ;(def.flags || []).forEach((field) => {
        row[field.field] = Boolean(draft[field.field])
      })
      const next = {
        ...misc,
        [def.key]: upsertById(misc[def.key], row),
      }
      await saveMiscBook(sideId, next, orbat)
      push(creating ? 'Created.' : 'Saved.', 'success')
      navigate(catalogueListPath(def.route, sideId))
    } catch (error) {
      push(error?.message || 'Could not save.', 'error')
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
        <SearchSelect
          size="small"
          label="Side"
          options={sides}
          value={sideId}
          onChange={(id) => setSideId(id === '' ? '' : String(id))}
          getOptionLabel={(side) => side.name}
          getOptionValue={(side) => String(side.id)}
          disabled={busy || !creating}
          disableClearable
        />
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        {(def.enums || []).map((field) => (
          <EnumChoiceField
            key={field.field}
            listKey={field.listKey}
            label={field.label}
            required
            options={choices[field.listKey] || EMPTY_LIST}
            value={draft[field.field] || ''}
            onChange={(id) => set(field.field, id === '' ? '' : Number(id))}
            canAdd={canAddEnum}
            sideId={sideId}
            disabled={busy}
            onAdded={(created) => {
              setChoices((current) => {
                const list = current[field.listKey] || []
                if (list.some((row) => String(row.id) === String(created.id))) return current
                return { ...current, [field.listKey]: sortEnumChoices([...list, created]) }
              })
            }}
          />
        ))}
        <FormGrid>
          {(def.numbers || []).map((field) => (
            <TextField
              key={field.field}
              size="small"
              type="number"
              required={Boolean(field.required)}
              label={field.label}
              value={numOrEmpty(draft[field.field])}
              onChange={(e) => set(field.field, e.target.value)}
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
